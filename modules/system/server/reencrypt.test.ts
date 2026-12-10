// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { getAuthSecretPath } from '@/lib/server/data-paths'
import { closeDatabaseConnections, type ManagedDatabase } from '@/lib/server/database'
import { saveAgentProvider } from '@/modules/agent/server/provider-store'
import { agentProviders } from '@/modules/agent/server/schema'
import {
  getAuthSecret,
  getAuthSecretSource,
  initializeAuthSecret,
} from '@/modules/auth/server/master-secret'
import { decryptStoredSecret } from '@/modules/auth/server/secret-crypto'
import { commentNotificationSettings } from '@/modules/comments/server/schema'
import {
  COMMENT_WEBHOOK_SECRET_AAD,
  COMMENT_WEBHOOK_SECRET_CONTEXT,
  saveCommentWebhookSettings,
} from '@/modules/comments/server/credentials-webhook'
import { mediaStorageSettings } from '@/modules/media/server/schema'
import { resolveConfiguredS3Config, saveMediaStorageSettings } from '@/modules/media/server/credentials-storage'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { reencryptAllStoredSecrets, rotateLocalAuthSecretFile } from './reencrypt'

let shared: SharedTestDatabase
let db: ManagedDatabase
let dataDir: string | null = null

const OLD_SECRET = 'nimora-old-auth-secret-aaa-0123456789'
const NEW_SECRET = 'nimora-new-auth-secret-bbb-9876543210'

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  await shared.reset()
  db = await shared.open()
  dataDir = null
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await db?.close()
  await closeDatabaseConnections()
  if (dataDir) {
    rmSync(dataDir, { recursive: true, force: true })
    dataDir = null
  }
})

afterAll(async () => {
  await shared?.close()
})

describe('AUTH_SECRET 密钥轮换与自托管文件原地热轮换（system/reencrypt）', () => {
  it('环境变量模式下使用 AUTH_SECRET_PREVIOUS 将旧 v2 密文重加密为当前主密钥密文且幂等', async () => {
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

    const rotated = await reencryptAllStoredSecrets(db, {
      masterSecret: NEW_SECRET,
      fallbackMasterSecrets: [OLD_SECRET],
    })
    expect(rotated.total).toBe(3)
    expect(rotated.reencrypted).toBe(3)
    expect(rotated.skipped).toBe(0)
    expect(rotated.failed).toBe(0)

    const secondRun = await reencryptAllStoredSecrets(db, {
      masterSecret: NEW_SECRET,
      fallbackMasterSecrets: [],
    })
    expect(secondRun.reencrypted).toBe(0)
    expect(secondRun.skipped).toBe(3)
    expect(secondRun.failed).toBe(0)

    const [pRow] = await db.select().from(agentProviders).where(eq(agentProviders.id, provider.id))
    expect(pRow.encryptedApiKey.startsWith('v2:')).toBe(true)
    expect(
      decryptStoredSecret(pRow.encryptedApiKey, 'agent:provider:v1', NEW_SECRET, {
        aad: `provider:${provider.id}`,
      }),
    ).toBe('sk-old-provider-key-1234')

    const s3 = await resolveConfiguredS3Config(db, NEW_SECRET)
    expect(s3?.secretAccessKey).toBe('r2-secret-access-key-xyz')

    const [wRow] = await db.select().from(commentNotificationSettings)
    expect(wRow.encryptedWebhookUrl.startsWith('v2:')).toBe(true)
    expect(
      decryptStoredSecret(wRow.encryptedWebhookUrl, COMMENT_WEBHOOK_SECRET_CONTEXT, NEW_SECRET, {
        aad: COMMENT_WEBHOOK_SECRET_AAD,
      }),
    ).toBe('https://hooks.example.com/nimora-comments')
  })

  it('自托管留空模式下可原子轮换 .data/auth-secret、重加密全库三表并重建认证实例', async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'nim-rotate-local-'))
    vi.stubEnv('NIMORA_DEPLOY_MODE', 'self-hosted')
    vi.stubEnv('AUTH_SECRET', '')
    vi.stubEnv('AUTH_SECRET_PREVIOUS', '')
    vi.stubEnv('DATA_DIR', dataDir)

    initializeAuthSecret()
    expect(getAuthSecretSource()).toBe('file')
    const oldSecret = getAuthSecret()!

    const provider = await saveAgentProvider(
      db,
      {
        name: 'Local File OpenAI',
        protocol: 'openai-responses',
        baseUrl: '',
        apiKey: 'sk-local-file-provider-9999',
        enabled: true,
        statelessStore: false,
      },
      { masterSecret: oldSecret },
    )
    await saveMediaStorageSettings(
      db,
      {
        mode: 's3',
        bucket: 'nimora-local',
        region: 'auto',
        endpoint: 'https://account.r2.cloudflarestorage.com',
        accessKeyId: 'AKIA_LOCAL',
        secretAccessKey: 'local-r2-secret-7777',
        keyPrefix: 'media',
        forcePathStyle: false,
      },
      { masterSecret: oldSecret },
    )
    await saveCommentWebhookSettings(
      db,
      {
        enabled: true,
        webhookUrl: 'https://hooks.example.com/local',
      },
      oldSecret,
    )

    const resetAuth = vi.fn()
    const rotated = await rotateLocalAuthSecretFile(db, { resetAuth })
    expect(rotated.total).toBe(3)
    expect(rotated.reencrypted).toBe(3)
    expect(rotated.failed).toBe(0)
    expect(resetAuth).toHaveBeenCalledTimes(1)

    const newSecret = getAuthSecret()!
    expect(newSecret).not.toBe(oldSecret)
    expect(readFileSync(getAuthSecretPath(), 'utf8').trim()).toBe(newSecret)

    const [pRow] = await db.select().from(agentProviders).where(eq(agentProviders.id, provider.id))
    expect(
      decryptStoredSecret(pRow.encryptedApiKey, 'agent:provider:v1', newSecret, {
        aad: `provider:${provider.id}`,
      }),
    ).toBe('sk-local-file-provider-9999')
    expect((await resolveConfiguredS3Config(db, newSecret))?.secretAccessKey).toBe('local-r2-secret-7777')
    const [mRow] = await db.select().from(mediaStorageSettings)
    expect(mRow.encryptedSecretAccessKey.startsWith('v2:')).toBe(true)
  })

  it('当数据库存在无法解密的损坏密文时，本地密钥轮换回滚事务并保留原密钥文件', async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'nim-rotate-fail-'))
    vi.stubEnv('NIMORA_DEPLOY_MODE', 'self-hosted')
    vi.stubEnv('AUTH_SECRET', '')
    vi.stubEnv('DATA_DIR', dataDir)

    initializeAuthSecret()
    const oldSecret = getAuthSecret()!

    await saveCommentWebhookSettings(
      db,
      {
        enabled: true,
        webhookUrl: 'https://hooks.example.com/ok',
      },
      oldSecret,
    )
    await saveAgentProvider(
      db,
      {
        name: 'Corrupted',
        protocol: 'openai-responses',
        baseUrl: '',
        apiKey: 'sk-other-key',
        enabled: true,
        statelessStore: false,
      },
      { masterSecret: 'completely-different-secret-xyz' },
    )

    const resetAuth = vi.fn()
    await expect(rotateLocalAuthSecretFile(db, { resetAuth })).rejects.toThrow('已回滚本次密钥轮换')
    expect(getAuthSecret()).toBe(oldSecret)
    expect(resetAuth).not.toHaveBeenCalled()
    expect(existsSync(getAuthSecretPath())).toBe(true)
    const [wRow] = await db.select().from(commentNotificationSettings)
    expect(
      decryptStoredSecret(wRow.encryptedWebhookUrl, COMMENT_WEBHOOK_SECRET_CONTEXT, oldSecret, {
        aad: COMMENT_WEBHOOK_SECRET_AAD,
      }),
    ).toBe('https://hooks.example.com/ok')
  })
})
