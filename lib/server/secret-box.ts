import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'

const SECRET_VERSION = 'v1'
const HKDF_SALT = Buffer.from('nimora:secret-box:salt:v1', 'utf8')
const AES_KEY_BYTES = 32
const GCM_IV_BYTES = 12
const GCM_TAG_BYTES = 16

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

/** 使用从主密钥派生的 AES-256-GCM 密钥加密敏感凭据，输出带版本号的密文字符串。 */
export function encryptSecret(plaintext: string, masterSecret: string, context: string): string {
  const key = deriveKey(masterSecret, context)
  const iv = randomBytes(GCM_IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [
    SECRET_VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join(':')
}

/** 解密由 encryptSecret 生成的 AES-256-GCM 密文；密钥错误或密文遭篡改时抛出异常。 */
export function decryptSecret(payload: string, masterSecret: string, context: string): string {
  const segments = payload.split(':')
  if (segments.length !== 4 || segments[0] !== SECRET_VERSION) {
    throw new Error('加密凭据格式不受支持。')
  }

  const [, ivPart, tagPart, cipherPart] = segments
  const iv = Buffer.from(ivPart, 'base64url')
  const tag = Buffer.from(tagPart, 'base64url')
  const ciphertext = Buffer.from(cipherPart, 'base64url')
  if (iv.length !== GCM_IV_BYTES || tag.length !== GCM_TAG_BYTES) {
    throw new Error('加密凭据校验数据长度异常。')
  }

  const key = deriveKey(masterSecret, context)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}

/** 生成用于界面回显的脱敏掩码，绝不暴露完整密钥。 */
export function maskSecret(plaintext: string): string {
  const trimmed = plaintext.trim()
  if (trimmed.length <= 8) return '••••••••'
  const prefix = trimmed.startsWith('sk-') ? 'sk-' : ''
  const tail = trimmed.slice(-4)
  return `${prefix}••••${tail}`
}
