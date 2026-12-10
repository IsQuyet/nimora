import { and, eq } from 'drizzle-orm'
import type { AnyPgColumn, AnyPgTable } from 'drizzle-orm/pg-core'
import type { AppDatabase } from '@/lib/server/database'
import { decryptSecret, encryptSecret, inspectSecretCiphertext } from '@/lib/server/secret-box'
import { UserFacingError } from '@/lib/server/user-facing-error'
import {
  getAuthSecret,
  getFallbackAuthSecrets,
  stageRotatedAuthSecretFile,
} from '@/modules/auth/server/master-secret'
import {
  buildCommentWebhookSecretAad,
  COMMENT_WEBHOOK_SECRET_CONTEXT,
} from '@/modules/comments/server/credentials-webhook'
import { commentNotificationSettings } from '@/modules/comments/server/schema'
import {
  buildLlmProviderSecretAad,
  LLM_PROVIDER_SECRET_CONTEXT,
} from '@/modules/llm/server/credentials-llm'
import { llmProviders } from '@/modules/llm/server/schema'
import {
  buildMediaStorageSecretAad,
  MEDIA_STORAGE_SECRET_CONTEXT,
} from '@/modules/media/server/credentials-storage'
import { mediaStorageSettings } from '@/modules/media/server/schema'

type DatabaseExecutor = Pick<AppDatabase, 'select' | 'update'>

export type EncryptedTableName =
  | 'llm_providers'
  | 'media_storage_settings'
  | 'comment_notification_settings'

export type SecretColumnSpec = {
  tableName: EncryptedTableName
  columnName: string
  table: AnyPgTable
  idColumn: AnyPgColumn
  ciphertextColumn: AnyPgColumn
  buildUpdateSet: (nextCiphertext: string, nowIso: string) => Record<string, unknown>
  context: string
  buildAad: (rowId: string) => string
}

/**
 * 全库加密凭据列的单一声明式注册表（受 architecture-guards.test.ts 自动扫描全仓 schema.ts 强校验防遗漏）。
 * 新增任意含 encrypted/secret 列的表时，只需在此追加一条声明即可自动接入主密钥轮换与重加密。
 */
export const SECRET_REENCRYPTION_REGISTRY: readonly SecretColumnSpec[] = [
  {
    tableName: 'llm_providers',
    columnName: 'encrypted_api_key',
    table: llmProviders,
    idColumn: llmProviders.id,
    ciphertextColumn: llmProviders.encryptedApiKey,
    buildUpdateSet: (encryptedApiKey, updatedAt) => ({ encryptedApiKey, updatedAt }),
    context: LLM_PROVIDER_SECRET_CONTEXT,
    buildAad: buildLlmProviderSecretAad,
  },
  {
    tableName: 'media_storage_settings',
    columnName: 'encrypted_secret_access_key',
    table: mediaStorageSettings,
    idColumn: mediaStorageSettings.key,
    ciphertextColumn: mediaStorageSettings.encryptedSecretAccessKey,
    buildUpdateSet: (encryptedSecretAccessKey, updatedAt) => ({ encryptedSecretAccessKey, updatedAt }),
    context: MEDIA_STORAGE_SECRET_CONTEXT,
    buildAad: buildMediaStorageSecretAad,
  },
  {
    tableName: 'comment_notification_settings',
    columnName: 'encrypted_webhook_url',
    table: commentNotificationSettings,
    idColumn: commentNotificationSettings.key,
    ciphertextColumn: commentNotificationSettings.encryptedWebhookUrl,
    buildUpdateSet: (encryptedWebhookUrl, updatedAt) => ({ encryptedWebhookUrl, updatedAt }),
    context: COMMENT_WEBHOOK_SECRET_CONTEXT,
    buildAad: buildCommentWebhookSecretAad,
  },
] as const

export type SecretReencryptionFailure = {
  table: EncryptedTableName
  id: string
  message: string
}

export type ReencryptSecretsResult = {
  total: number
  reencrypted: number
  skipped: number
  failed: number
  failures: SecretReencryptionFailure[]
}

/**
 * 按声明式注册表扫描全库加密凭据列，
 * 将旧 `AUTH_SECRET`（不同 `kid`）加密的记录用回退密钥解密，并乐观锁重加密为当前主密钥密文。
 */
export async function reencryptAllStoredSecrets(
  database: DatabaseExecutor,
  options: {
    masterSecret?: string | null
    fallbackMasterSecrets?: readonly string[]
    force?: boolean
  } = {},
): Promise<ReencryptSecretsResult> {
  const masterSecret = options.masterSecret !== undefined ? options.masterSecret : getAuthSecret()
  if (!masterSecret) {
    throw new Error('缺少 AUTH_SECRET，无法执行全库凭据重加密。')
  }
  const fallbackMasterSecrets = options.fallbackMasterSecrets ?? getFallbackAuthSecrets()
  const nowIso = new Date().toISOString()

  let total = 0
  let reencrypted = 0
  let skipped = 0
  const failures: SecretReencryptionFailure[] = []

  for (const spec of SECRET_REENCRYPTION_REGISTRY) {
    const rows = await database
      .select({
        id: spec.idColumn,
        ciphertext: spec.ciphertextColumn,
      })
      .from(spec.table)

    for (const row of rows) {
      const id = String(row.id ?? '')
      const ciphertext = typeof row.ciphertext === 'string' ? row.ciphertext : ''
      if (!ciphertext) continue

      total += 1
      const inspected = inspectSecretCiphertext(ciphertext, masterSecret)
      if (!options.force && !inspected.needsReencryption) {
        skipped += 1
        continue
      }

      const aad = spec.buildAad(id)
      try {
        const plaintext = decryptSecret(ciphertext, masterSecret, spec.context, {
          aad,
          fallbackMasterSecrets,
        })
        const nextCiphertext = encryptSecret(plaintext, masterSecret, spec.context, { aad })
        await database
          .update(spec.table)
          .set(spec.buildUpdateSet(nextCiphertext, nowIso))
          .where(and(eq(spec.idColumn, id), eq(spec.ciphertextColumn, ciphertext)))
        reencrypted += 1
      } catch (error) {
        failures.push({
          table: spec.tableName,
          id,
          message: error instanceof Error ? error.message : '重加密失败。',
        })
      }
    }
  }

  return {
    total,
    reencrypted,
    skipped,
    failed: failures.length,
    failures,
  }
}

/**
 * 自托管文件托管模式原地热轮换：
 * 在数据库事务内重加密全库凭据后原子替换 `.data/auth-secret`，并重建内存中的 Better Auth 实例。
 */
export async function rotateLocalAuthSecretFile(
  database: AppDatabase,
  options: {
    nextSecret?: string
    resetAuth?: () => void
  } = {},
): Promise<ReencryptSecretsResult> {
  const staged = stageRotatedAuthSecretFile(options.nextSecret)
  try {
    const result = await database.transaction(async transaction => {
      const outcome = await reencryptAllStoredSecrets(transaction, {
        masterSecret: staged.nextSecret,
        fallbackMasterSecrets: [staged.oldSecret],
        force: true,
      })
      if (outcome.failed > 0) {
        throw new UserFacingError(
          `部分历史凭据无法使用当前主密钥解密（失败 ${outcome.failed} 条），已回滚本次密钥轮换。`,
        )
      }
      return outcome
    })
    staged.commit()
    options.resetAuth?.()
    return result
  } catch (error) {
    staged.discard()
    throw error
  }
}
