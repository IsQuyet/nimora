import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { getAuthSecretPath } from '@/lib/server/data-paths'
import { resolvePlatformEnvironment } from '@/lib/server/platform'
import { UserFacingError } from '@/lib/server/user-facing-error'
import {
  decryptSecret,
  encryptSecret,
  maskSecret,
} from '@/lib/server/secret-box'
import type { AuthSecretSource } from '../model'

export { maskSecret, type AuthSecretSource }

export function generateAuthSecretValue(): string {
  return randomBytes(32).toString('base64url')
}

export function getAuthSecretSource(): AuthSecretSource {
  if (process.env.AUTH_SECRET?.trim()) return 'env'
  if (resolvePlatformEnvironment().hasPersistentDisk && existsSync(getAuthSecretPath())) {
    return 'file'
  }
  return 'unset'
}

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
  const secret = generateAuthSecretValue()

  try {
    // 独占创建，不覆盖已有文件，避免两个启动进程互相更换密钥。
    writeFileSync(filename, `${secret}\n`, { flag: 'wx', mode: 0o600, flush: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || !getAuthSecret()) throw error
  }
}

export type StagedAuthSecretRotation = {
  oldSecret: string
  nextSecret: string
  stagedPath: string
  commit: () => void
  discard: () => void
}

/**
 * 为自托管文件托管模式准备原子密钥轮换：先写入同目录临时文件，待数据库事务提交后再 `rename` 替换。
 */
export function stageRotatedAuthSecretFile(
  nextSecret: string = generateAuthSecretValue(),
): StagedAuthSecretRotation {
  if (!resolvePlatformEnvironment().hasPersistentDisk || process.env.AUTH_SECRET?.trim()) {
    throw new UserFacingError('当前环境使用环境变量托管 AUTH_SECRET，请通过环境变量更新后重启或重新部署。')
  }
  const oldSecret = getAuthSecret()
  if (!oldSecret) {
    throw new UserFacingError('本地主密钥尚未初始化，无法执行轮换。')
  }

  const filename = getAuthSecretPath()
  mkdirSync(dirname(filename), { recursive: true, mode: 0o700 })
  const stagedPath = `${filename}.next-${randomBytes(6).toString('hex')}`
  writeFileSync(stagedPath, `${nextSecret}\n`, { flag: 'wx', mode: 0o600, flush: true })

  return {
    oldSecret,
    nextSecret,
    stagedPath,
    commit: () => {
      renameSync(stagedPath, filename)
    },
    discard: () => {
      rmSync(stagedPath, { force: true })
    },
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

/** 解密数据库里保存的第三方凭据（支持 v2 AAD 绑定及 AUTH_SECRET_PREVIOUS 密钥轮换回退）。 */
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
