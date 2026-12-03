import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { getAuthSecretPath } from '@/lib/server/data-paths'
import { resolvePlatformEnvironment } from '@/lib/server/platform'
import { UserFacingError } from '@/lib/server/user-facing-error'
import {
  computeSecretKeyId,
  decryptSecret,
  encryptSecret,
  inspectSecretCiphertext,
  maskSecret,
  type SecretCiphertextInspection,
} from '@/lib/server/secret-box'

export { maskSecret, type SecretCiphertextInspection }

export function getAuthSecret() {
  const configured = process.env.AUTH_SECRET?.trim()
  if (configured) return configured
  if (!resolvePlatformEnvironment().hasPersistentDisk) return null

  try {
    const secret = readFileSync(getAuthSecretPath(), 'utf8').trim()
    if (!secret) throw new UserFacingError('会话密钥文件为空，请检查持久化目录。')

    return secret
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

export function initializeAuthSecret() {
  if (!resolvePlatformEnvironment().hasPersistentDisk) return
  if (getAuthSecret()) return

  const filename = getAuthSecretPath()
  mkdirSync(dirname(filename), { recursive: true, mode: 0o700 })
  const secret = randomBytes(32).toString('base64url')

  try {
    // 独占创建，不覆盖已有文件，避免两个启动进程互相更换密钥。
    writeFileSync(filename, `${secret}\n`, { flag: 'wx', mode: 0o600, flush: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || !getAuthSecret()) throw error
  }
}

export function hasEncryptionSecret(): boolean {
  return Boolean(getAuthSecret())
}

/** 读取轮换过渡期的旧 AUTH_SECRET（逗号分隔），供解密历史密文时自动回退。 */
export function getFallbackAuthSecrets(environment: Readonly<Record<string, string | undefined>> = process.env): string[] {
  const raw = environment.AUTH_SECRET_PREVIOUS?.trim()
  if (!raw) return []
  return raw
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
}

/** 使用站点主密钥派生加密上下文加密第三方凭据；无持久化盘且未配置 AUTH_SECRET 时明确拒绝。 */
export function encryptStoredSecret(
  plaintext: string,
  context: string,
  masterSecret: string | null = getAuthSecret(),
  options: { aad?: string } = {},
): string {
  if (!masterSecret) {
    throw new UserFacingError('缺少 AUTH_SECRET，无法加密保存凭据。')
  }
  return encryptSecret(plaintext, masterSecret, context, options)
}

export function getPrimaryAuthKeyId(masterSecret: string | null = getAuthSecret()): string | null {
  return masterSecret ? computeSecretKeyId(masterSecret) : null
}

export function inspectStoredSecretStatus(
  ciphertext: string,
  masterSecret: string | null = getAuthSecret(),
): SecretCiphertextInspection {
  return inspectSecretCiphertext(ciphertext, masterSecret)
}

/** 解密数据库里保存的第三方凭据（支持 v1 历史密文、v2 AAD 绑定及 AUTH_SECRET_PREVIOUS 密钥轮换回退）。 */
export function decryptStoredSecret(
  ciphertext: string,
  context: string,
  masterSecret: string | null = getAuthSecret(),
  options: { aad?: string } = {},
): string {
  if (!masterSecret) {
    throw new UserFacingError('缺少 AUTH_SECRET，无法解密已保存的凭据。')
  }
  return decryptSecret(ciphertext, masterSecret, context, {
    ...options,
    fallbackMasterSecrets: getFallbackAuthSecrets(),
  })
}
