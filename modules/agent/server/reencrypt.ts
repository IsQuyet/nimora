import 'server-only'
import { and, eq } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { decryptSecret, encryptSecret, inspectSecretCiphertext } from '@/lib/server/secret-box'
import {
  getAuthSecret,
  getFallbackAuthSecrets,
  getPrimaryAuthKeyId,
} from '@/modules/auth/server/secret'
import { commentNotificationSettings } from '@/modules/comments/server/schema'
import { COMMENT_WEBHOOK_SECRET_AAD, COMMENT_WEBHOOK_SECRET_CONTEXT } from '@/modules/comments/server/webhook'
import { mediaStorageSettings } from '@/modules/media/server/schema'
import type { SecretRotationSummary } from '../model'
import { agentProviders } from './schema'

const AGENT_PROVIDER_SECRET_CONTEXT = 'agent:provider:v1'
const MEDIA_STORAGE_SECRET_CONTEXT = 'media:storage:v1'

export type SecretReencryptionFailure = {
  table: 'agent_providers' | 'media_storage_settings' | 'comment_notification_settings'
  id: string
  message: string
}

export type ReencryptSecretsResult = {
  total: number
  reencrypted: number
  skipped: number
  failed: number
  failures: SecretReencryptionFailure[]
  summary: SecretRotationSummary
}

type EncryptedRecordDescriptor = {
  table: SecretReencryptionFailure['table']
  id: string
  ciphertext: string
  context: string
  aad: string
  update: (nextCiphertext: string, nowIso: string) => Promise<void>
}

async function collectEncryptedRecords(database: AppDatabase): Promise<EncryptedRecordDescriptor[]> {
  const descriptors: EncryptedRecordDescriptor[] = []

  const providers = await database.select().from(agentProviders)
  for (const row of providers) {
    if (!row.encryptedApiKey) continue
    descriptors.push({
      table: 'agent_providers',
      id: row.id,
      ciphertext: row.encryptedApiKey,
      context: AGENT_PROVIDER_SECRET_CONTEXT,
      aad: `provider:${row.id}`,
      update: async (nextCiphertext, nowIso) => {
        await database
          .update(agentProviders)
          .set({ encryptedApiKey: nextCiphertext, updatedAt: nowIso })
          .where(and(eq(agentProviders.id, row.id), eq(agentProviders.encryptedApiKey, row.encryptedApiKey)))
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

export async function getSecretRotationSummary(
  database: AppDatabase,
  options: {
    masterSecret?: string | null
    fallbackMasterSecrets?: readonly string[]
  } = {},
): Promise<SecretRotationSummary> {
  const masterSecret = options.masterSecret !== undefined ? options.masterSecret : getAuthSecret()
  const fallbackKeys = options.fallbackMasterSecrets ?? getFallbackAuthSecrets()
  const records = await collectEncryptedRecords(database)

  let currentSecrets = 0
  let legacySecrets = 0
  for (const record of records) {
    const inspected = inspectSecretCiphertext(record.ciphertext, masterSecret)
    if (inspected.isPrimaryCurrent) {
      currentSecrets += 1
    } else {
      legacySecrets += 1
    }
  }

  return {
    encryptionReady: Boolean(masterSecret),
    primaryKeyId: getPrimaryAuthKeyId(masterSecret),
    fallbackKeyCount: fallbackKeys.length,
    totalSecrets: records.length,
    currentSecrets,
    legacySecrets,
    hasDedicatedToolApprovalSecret: Boolean(process.env.TOOL_APPROVAL_SECRET?.trim()),
  }
}

/**
 * 密钥轮换重加密闭环：
 * 扫描全库 3 张加密凭据表（AI 供应商 API Key、S3/R2 Secret Access Key、评论 Webhook URL），
 * 将所有 `v1` 历史密文或非当前主 `AUTH_SECRET`（旧 `kid`）加密的记录使用回退密钥解密，
 * 并用当前主 `AUTH_SECRET` 重新加密为 `v2 + AAD` 落盘。
 */
export async function reencryptAllStoredSecrets(
  database: AppDatabase,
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

  const summary = await getSecretRotationSummary(database, {
    masterSecret,
    fallbackMasterSecrets,
  })

  return {
    total: records.length,
    reencrypted,
    skipped,
    failed: failures.length,
    failures,
    summary,
  }
}
