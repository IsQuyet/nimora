// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { closeDatabaseConnections, type ManagedDatabase } from '@/lib/server/database'
import { encryptSecret } from '@/lib/server/secret-box'
import { commentNotificationSettings } from '@/modules/comments/server/schema'
import {
  COMMENT_WEBHOOK_SECRET_AAD,
  COMMENT_WEBHOOK_SECRET_CONTEXT,
  saveCommentWebhookSettings,
} from '@/modules/comments/server/webhook'
import { mediaStorageSettings } from '@/modules/media/server/schema'
import { resolveConfiguredS3Config, saveMediaStorageSettings } from '@/modules/media/server/storage-settings'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { decryptStoredSecret } from '@/modules/auth/server/secret'
import { saveAgentProvider } from './provider-store'
import { getSecretRotationSummary, reencryptAllStoredSecrets } from './reencrypt'
import { agentProviders } from './schema'

let shared: SharedTestDatabase
let db: ManagedDatabase

const OLD_SECRET = 'nimora-old-auth-secret-aaa-0123456789'
const NEW_SECRET = 'nimora-new-auth-secret-bbb-9876543210'

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  await shared.reset()
  db = await shared.open()
})

afterEach(async () => {
  await db?.close()
  await closeDatabaseConnections()
})

afterAll(async () => {
  await shared?.close()
})

describe('AUTH_SECRET 密钥轮换与全库三表重加密闭环（reencrypt）', () => {
  it('将历史 v1 与旧密钥 v2 密文一次性重加密至当前主密钥 v2+AAD，移除旧密钥后仍可完整解密三张表', async () => {
    // 1. 使用 OLD_SECRET 写入三张表：AI Provider、S3/R2 Storage、Comment Webhook
    const provider = await saveAgentProvider(
      db,
      {
        name: 'Rotation OpenAI',
        protocol: 'openai-responses',
        baseUrl: '',
        apiKey: 'sk-old-provider-key-1234',
        enabled: true,
        statelessStore: false,
      },
      { masterSecret: OLD_SECRET },
    )

    // 刻意将 agent_providers 降级为历史 v1 无 AAD 密文，验证 v1 -> v2+AAD 升级
    const legacyV1Cipher = encryptSecret('sk-old-provider-key-1234', OLD_SECRET, 'agent:provider:v1')
    expect(legacyV1Cipher.startsWith('v1:')).toBe(true)
    await db
      .update(agentProviders)
      .set({ encryptedApiKey: legacyV1Cipher })
      .where(eq(agentProviders.id, provider.id))

    await saveMediaStorageSettings(
      db,
      {
        mode: 's3',
        bucket: 'nimora-bucket',
        region: 'auto',
        endpoint: 'https://account.r2.cloudflarestorage.com',
        accessKeyId: 'AKIA_ROTATION_TEST',
        secretAccessKey: 'r2-secret-access-key-xyz',
        keyPrefix: 'media',
        forcePathStyle: false,
      },
      { masterSecret: OLD_SECRET },
    )

    await saveCommentWebhookSettings(
      db,
      {
        enabled: true,
        webhookUrl: 'https://hooks.example.com/nimora-comments',
      },
      OLD_SECRET,
    )

    // 2. 切换到 NEW_SECRET（携带 OLD_SECRET 作为 fallback），检查待重加密计数为 3
    const before = await getSecretRotationSummary(db, {
      masterSecret: NEW_SECRET,
      fallbackMasterSecrets: [OLD_SECRET],
    })
    expect(before.totalSecrets).toBe(3)
    expect(before.currentSecrets).toBe(0)
    expect(before.legacySecrets).toBe(3)
    expect(before.fallbackKeyCount).toBe(1)

    // 3. 执行重加密闭环
    const rotated = await reencryptAllStoredSecrets(db, {
      masterSecret: NEW_SECRET,
      fallbackMasterSecrets: [OLD_SECRET],
    })
    expect(rotated.total).toBe(3)
    expect(rotated.reencrypted).toBe(3)
    expect(rotated.skipped).toBe(0)
    expect(rotated.failed).toBe(0)
    expect(rotated.summary.legacySecrets).toBe(0)
    expect(rotated.summary.currentSecrets).toBe(3)

    // 再次执行幂等跳过全部 3 条
    const secondRun = await reencryptAllStoredSecrets(db, {
      masterSecret: NEW_SECRET,
      fallbackMasterSecrets: [],
    })
    expect(secondRun.reencrypted).toBe(0)
    expect(secondRun.skipped).toBe(3)
    expect(secondRun.failed).toBe(0)

    // 4. 移除 OLD_SECRET 后，仅凭 NEW_SECRET 即可解密所有 3 张表且均为 v2 密文
    const [pRow] = await db.select().from(agentProviders).where(eq(agentProviders.id, provider.id))
    expect(pRow.encryptedApiKey.startsWith('v2:')).toBe(true)
    expect(
      decryptStoredSecret(pRow.encryptedApiKey, 'agent:provider:v1', NEW_SECRET, {
        aad: `provider:${provider.id}`,
      }),
    ).toBe('sk-old-provider-key-1234')

    const s3 = await resolveConfiguredS3Config(db, NEW_SECRET)
    expect(s3?.secretAccessKey).toBe('r2-secret-access-key-xyz')

    const [mRow] = await db.select().from(mediaStorageSettings)
    expect(mRow.encryptedSecretAccessKey.startsWith('v2:')).toBe(true)

    const [wRow] = await db.select().from(commentNotificationSettings)
    expect(wRow.encryptedWebhookUrl.startsWith('v2:')).toBe(true)
    expect(
      decryptStoredSecret(wRow.encryptedWebhookUrl, COMMENT_WEBHOOK_SECRET_CONTEXT, NEW_SECRET, {
        aad: COMMENT_WEBHOOK_SECRET_AAD,
      }),
    ).toBe('https://hooks.example.com/nimora-comments')
  })
})
