import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { getAuthSecretPath } from '@/lib/server/data-paths'
import { resolvePlatformEnvironment } from '@/lib/server/platform'
import { decryptSecret, encryptSecret, maskSecret } from '@/lib/server/secret-box'

export { maskSecret }

export function getAuthSecret() {
  const configured = process.env.AUTH_SECRET?.trim()
  if (configured) return configured
  if (!resolvePlatformEnvironment().hasPersistentDisk) return null

  try {
    const secret = readFileSync(getAuthSecretPath(), 'utf8').trim()
    if (!secret) throw new Error('会话密钥文件为空，请检查持久化目录。')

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

/** 使用站点主密钥派生加密上下文加密第三方凭据；无持久化盘且未配置 AUTH_SECRET 时明确拒绝。 */
export function encryptStoredSecret(
  plaintext: string,
  context: string,
  masterSecret: string | null = getAuthSecret(),
): string {
  if (!masterSecret) {
    throw new Error('缺少 AUTH_SECRET，无法加密保存凭据。')
  }
  return encryptSecret(plaintext, masterSecret, context)
}

/** 解密数据库里保存的第三方凭据。 */
export function decryptStoredSecret(
  ciphertext: string,
  context: string,
  masterSecret: string | null = getAuthSecret(),
): string {
  if (!masterSecret) {
    throw new Error('缺少 AUTH_SECRET，无法解密已保存的凭据。')
  }
  return decryptSecret(ciphertext, masterSecret, context)
}
