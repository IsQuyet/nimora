import { createHmac } from 'node:crypto'
import {
  decryptSecret,
  encryptSecret,
  maskSecret,
} from '@/lib/server/secret-box'
import { UserFacingError } from '@/lib/server/user-facing-error'
import {
  getAuthSecret,
  getFallbackAuthSecrets,
  hasEncryptionSecret,
} from './master-secret'

export { hasEncryptionSecret, maskSecret }

/**
 * 基于站点主密钥单向派生域隔离的 HMAC 签名密钥（不暴露原始 AUTH_SECRET 明文），
 * 供上层路由为工具审批签名等场景安全注入派生密钥。
 */
export function deriveScopedSigningKey(scope: string): string | undefined {
  const masterSecret = getAuthSecret()
  if (!masterSecret) return undefined
  return createHmac('sha256', masterSecret).update(scope).digest('base64url')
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
