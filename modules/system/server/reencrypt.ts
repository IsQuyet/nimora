import { and, eq } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { decryptSecret, encryptSecret, inspectSecretCiphertext } from '@/lib/server/secret-box'
import { UserFacingError } from '@/lib/server/user-facing-error'
import {
  buildLlmProviderSecretAad,
  LLM_PROVIDER_SECRET_CONTEXT,
} from '@/modules/llm/server/credentials-llm'
import { llmProviders } from '@/modules/llm/server/schema'
import {
  getAuthSecret,
  getFallbackAuthSecrets,
  stageRotatedAuthSecretFile,
} from '@/modules/auth/server/master-secret'
import {
  COMMENT_WEBHOOK_SECRET_AAD,
  COMMENT_WEBHOOK_SECRET_CONTEXT,
  commentNotificationSettings,
} from '@/modules/comments/server/schema'
import { mediaStorageSettings } from '@/modules/media/server/schema'

const MEDIA_STORAGE_SECRET_CONTEXT = 'media:storage:v1'

type DatabaseExecutor = Pick<AppDatabase, 'select' | 'update'>

export type SecretReencryptionFailure = {
  table: 'llm_providers' | 'media_storage_settings' | 'comment_notification_settings'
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

type EncryptedRecordDescriptor = {
  table: SecretReencryptionFailure['table']
  id: string
  ciphertext: string
  context: string
  aad: string
  update: (nextCiphertext: string, nowIso: string) => Promise<void>
}

async function collectEncryptedRecords(database: DatabaseExecutor): Promise<EncryptedRecordDescriptor[]> {
  const descriptors: EncryptedRecordDescriptor[] = []

  const providers = await database.select().from(llmProviders)
  for (const row of providers) {
    if (!row.encryptedApiKey) continue
    descriptors.push({
      table: 'llm_providers',
      id: row.id,
      ciphertext: row.encryptedApiKey,
      context: LLM_PROVIDER_SECRET_CONTEXT,
      aad: buildLlmProviderSecretAad(row.id),
      update: async (nextCiphertext, nowIso) => {
        await database
          .update(llmProviders)
          .set({ encryptedApiKey: nextCiphertext, updatedAt: nowIso })
          .where(and(eq(llmProviders.id, row.id), eq(llmProviders.encryptedApiKey, row.encryptedApiKey)))
      },
    })
  }

  const storages = await database.select().from(mediaStorageSettings)
  for (const row of storages) {
    if (!row.encryptedSecretAccessKey) continue
    descriptors.push({
      table: 'media_storage_settings',
      id: row.key,
      ciphertext: row.encryptedSecretAccessKey,
      context: MEDIA_STORAGE_SECRET_CONTEXT,
      aad: `storage:${row.key}`,
      update: async (nextCiphertext, nowIso) => {
        await database
          .update(mediaStorageSettings)
          .set({ encryptedSecretAccessKey: nextCiphertext, updatedAt: nowIso })
          .where(
            and(
              eq(mediaStorageSettings.key, row.key),
              eq(mediaStorageSettings.encryptedSecretAccessKey, row.encryptedSecretAccessKey),
            ),
          )
      },
    })
  }

  const webhooks = await database.select().from(commentNotificationSettings)
  for (const row of webhooks) {
    if (!row.encryptedWebhookUrl) continue
    descriptors.push({
      table: 'comment_notification_settings',
      id: row.key,
      ciphertext: row.encryptedWebhookUrl,
      context: COMMENT_WEBHOOK_SECRET_CONTEXT,
      aad: row.key === 'default' ? COMMENT_WEBHOOK_SECRET_AAD : `comments:webhook:${row.key}`,
      update: async (nextCiphertext, nowIso) => {
        await database
          .update(commentNotificationSettings)
          .set({ encryptedWebhookUrl: nextCiphertext, updatedAt: nowIso })
          .where(
            and(
              eq(commentNotificationSettings.key, row.key),
              eq(commentNotificationSettings.encryptedWebhookUrl, row.encryptedWebhookUrl),
            ),
          )
      },
    })
  }

  return descriptors
}

/**
 * 扫描全库 3 张加密凭据表（AI 供应商 API Key、S3/R2 Secret Access Key、评论 Webhook URL），
 * 将旧 `AUTH_SECRET`（不同 `kid`）加密的记录用回退密钥解密，并重新加密为当前主密钥密文。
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
  const records = await collectEncryptedRecords(database)
  const nowIso = new Date().toISOString()

  let reencrypted = 0
  let skipped = 0
  const failures: SecretReencryptionFailure[] = []

  for (const record of records) {
    const inspected = inspectSecretCiphertext(record.ciphertext, masterSecret)
    if (!options.force && !inspected.needsReencryption) {
      skipped += 1
      continue
    }

    try {
      const plaintext = decryptSecret(record.ciphertext, masterSecret, record.context, {
        aad: record.aad,
        fallbackMasterSecrets,
      })
      const nextCiphertext = encryptSecret(plaintext, masterSecret, record.context, {
        aad: record.aad,
      })
      await record.update(nextCiphertext, nowIso)
      reencrypted += 1
    } catch (error) {
      failures.push({
        table: record.table,
        id: record.id,
        message: error instanceof Error ? error.message : '重加密失败。',
      })
    }
  }

  return {
    total: records.length,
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
