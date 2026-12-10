import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto'

const SECRET_VERSION = 'v2'
const HKDF_SALT = Buffer.from('nimora:secret-box:salt:v1', 'utf8')
const AES_KEY_BYTES = 32
const GCM_IV_BYTES = 12
const GCM_TAG_BYTES = 16

export type EncryptSecretOptions = {
  /** 可选记录级附加认证数据（AAD，如主键 ID），绑定密文与所属数据库记录防止跨行移植。 */
  aad?: string
  /** 可选自定义密钥版本标识（默认取主密钥短指纹，便于密钥轮换定位）。 */
  keyId?: string
}

export type DecryptSecretOptions = {
  /** 与加密时一致的记录级 AAD。 */
  aad?: string
  /** 轮换过渡期的旧主密钥候选列表，当前主密钥解密失败时按序回退。 */
  fallbackMasterSecrets?: readonly string[]
}

export function computeSecretKeyId(masterSecret: string): string {
  return createHash('sha256')
    .update(`nimora:kid:${masterSecret}`)
    .digest('base64url')
    .slice(0, 8)
}

export type SecretCiphertextInspection = {
  version: 'v2' | 'unknown'
  keyId: string | null
  isPrimaryCurrent: boolean
  needsReencryption: boolean
}

/**
 * 检查数据库密文头部的版本与密钥短指纹，用于识别需要重加密的旧 `AUTH_SECRET` 密文。
 */
export function inspectSecretCiphertext(
  payload: string,
  primaryMasterSecret: string | null | undefined,
): SecretCiphertextInspection {
  const segments = payload.split(':')
  const version = segments[0]
  if (version === SECRET_VERSION && segments.length === 5) {
    const keyId = segments[1] || null
    const expectedKid = primaryMasterSecret ? computeSecretKeyId(primaryMasterSecret) : null
    const isPrimaryCurrent = Boolean(keyId && expectedKid && keyId === expectedKid)
    return {
      version: 'v2',
      keyId,
      isPrimaryCurrent,
      needsReencryption: !isPrimaryCurrent,
    }
  }
  return {
    version: 'unknown',
    keyId: null,
    isPrimaryCurrent: false,
    needsReencryption: true,
  }
}

function deriveKey(masterSecret: string, context: string): Buffer {
  if (!masterSecret) {
    throw new Error('缺少加密主密钥（AUTH_SECRET），无法处理加密凭据。')
  }
  const derived = hkdfSync(
    'sha256',
    Buffer.from(masterSecret, 'utf8'),
    HKDF_SALT,
    Buffer.from(`nimora:secret:${context}`, 'utf8'),
    AES_KEY_BYTES,
  )
  return Buffer.from(derived)
}

/**
 * 使用从主密钥派生的 AES-256-GCM 密钥加密敏感凭据，统一输出带密钥指纹与可选 AAD 的 `v2:<kid>:<iv>:<tag>:<ciphertext>` 格式。
 */
export function encryptSecret(
  plaintext: string,
  masterSecret: string,
  context: string,
  options: EncryptSecretOptions = {},
): string {
  const key = deriveKey(masterSecret, context)
  const iv = randomBytes(GCM_IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)

  if (options.aad !== undefined) {
    cipher.setAAD(Buffer.from(`${context}:${options.aad}`, 'utf8'))
  }

  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  const kid = options.keyId?.trim() || computeSecretKeyId(masterSecret)

  return [
    SECRET_VERSION,
    kid,
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join(':')
}

function tryDecryptWithSecret(
  iv: Buffer,
  tag: Buffer,
  ciphertext: Buffer,
  masterSecret: string,
  context: string,
  aad?: string,
): string {
  const key = deriveKey(masterSecret, context)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  if (aad !== undefined) {
    decipher.setAAD(Buffer.from(`${context}:${aad}`, 'utf8'))
  }
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}

/**
 * 解密由 encryptSecret 生成的 AES-256-GCM `v2` 密文；
 * 支持在主密钥轮换过渡期按 `fallbackMasterSecrets` 自动回退。
 */
export function decryptSecret(
  payload: string,
  masterSecret: string,
  context: string,
  options: DecryptSecretOptions = {},
): string {
  const segments = payload.split(':')
  if (segments[0] !== SECRET_VERSION || segments.length !== 5) {
    throw new Error('加密凭据格式不受支持。')
  }
  const [, kid, ivPart, tagPart, cipherPart] = segments

  const iv = Buffer.from(ivPart, 'base64url')
  const tag = Buffer.from(tagPart, 'base64url')
  const ciphertext = Buffer.from(cipherPart, 'base64url')
  if (iv.length !== GCM_IV_BYTES || tag.length !== GCM_TAG_BYTES) {
    throw new Error('加密凭据校验数据长度异常。')
  }

  const candidates: string[] = []
  if (masterSecret) candidates.push(masterSecret)
  for (const fallback of options.fallbackMasterSecrets ?? []) {
    const trimmed = fallback.trim()
    if (trimmed && !candidates.includes(trimmed)) candidates.push(trimmed)
  }
  if (candidates.length === 0) {
    throw new Error('缺少加密主密钥（AUTH_SECRET），无法处理加密凭据。')
  }

  // 优先尝试指纹匹配的密钥，缩短轮换过渡期解密开销
  const orderedCandidates =
    kid && candidates.length > 1
      ? [
          ...candidates.filter(secret => computeSecretKeyId(secret) === kid),
          ...candidates.filter(secret => computeSecretKeyId(secret) !== kid),
        ]
      : candidates

  let lastError: unknown
  for (const candidate of orderedCandidates) {
    try {
      return tryDecryptWithSecret(
        iv,
        tag,
        ciphertext,
        candidate,
        context,
        options.aad,
      )
    } catch (error) {
      lastError = error
    }
  }

  throw lastError instanceof Error ? lastError : new Error('加密凭据解密失败。')
}

/** 生成用于界面回显的脱敏掩码，绝不暴露完整密钥。 */
export function maskSecret(plaintext: string): string {
  const trimmed = plaintext.trim()
  if (trimmed.length <= 8) return '••••••••'
  const prefix = trimmed.startsWith('sk-') ? 'sk-' : ''
  const tail = trimmed.slice(-4)
  return `${prefix}••••${tail}`
}
