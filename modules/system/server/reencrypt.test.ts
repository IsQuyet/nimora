// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { getAuthSecretPath } from '@/lib/server/data-paths'
import { closeDatabaseConnections, type ManagedDatabase } from '@/lib/server/database'
import { saveLlmProvider } from '@/modules/llm/server/credentials-llm'
import { llmProviders } from '@/modules/llm/server/schema'
import {
  getAuthSecret,
  getAuthSecretSource,
  initializeAuthSecret,
} from '@/modules/auth/server/master-secret'
import { decryptStoredSecret } from '@/modules/auth/server/secret-crypto'
import { commentNotificationSettings } from '@/modules/comments/server/schema'
import {
  buildCommentWebhookSecretAad,
  COMMENT_WEBHOOK_SECRET_CONTEXT,
  saveCommentWebhookSettings,
} from '@/modules/comments/server/credentials-webhook'
import { createGalleryStore } from '@/modules/gallery/server/store'
import { createFileMediaStorage } from '@/modules/media/server/storage'
import { mediaStorageSettings } from '@/modules/media/server/schema'
import { resolveConfiguredS3Config, saveMediaStorageSettings } from '@/modules/media/server/credentials-storage'
import { posts } from '@/modules/posts/server/schema'
import { createPostStore } from '@/modules/posts/server/store'
import { createSiteStore } from '@/modules/site/server/site-store'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { bootstrapDatabaseSeed } from './bootstrap-seed'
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
    const provider = await saveLlmProvider(
      db,
      {
        name: 'Rotation OpenAI',
        protocol: 'openai-responses',
        baseUrl: '',
        apiKey: 'sk-old-provider-key-1234',
        enabled: true,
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

    const [pRow] = await db.select().from(llmProviders).where(eq(llmProviders.id, provider.id))
    expect(pRow.encryptedApiKey.startsWith('v2:')).toBe(true)
    expect(
      decryptStoredSecret(pRow.encryptedApiKey, 'llm:provider:v1', NEW_SECRET, {
        aad: `provider:${provider.id}`,
      }),
    ).toBe('sk-old-provider-key-1234')

    const s3 = await resolveConfiguredS3Config(db, NEW_SECRET)
    expect(s3?.secretAccessKey).toBe('r2-secret-access-key-xyz')

    const [wRow] = await db.select().from(commentNotificationSettings)
    expect(wRow.encryptedWebhookUrl.startsWith('v2:')).toBe(true)
    expect(
      decryptStoredSecret(wRow.encryptedWebhookUrl, COMMENT_WEBHOOK_SECRET_CONTEXT, NEW_SECRET, {
        aad: buildCommentWebhookSecretAad('default'),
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

    const provider = await saveLlmProvider(
      db,
      {
        name: 'Local File OpenAI',
        protocol: 'openai-responses',
        baseUrl: '',
        apiKey: 'sk-local-file-provider-9999',
        enabled: true,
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

    const [pRow] = await db.select().from(llmProviders).where(eq(llmProviders.id, provider.id))
    expect(
      decryptStoredSecret(pRow.encryptedApiKey, 'llm:provider:v1', newSecret, {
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
    await saveLlmProvider(
      db,
      {
        name: 'Corrupted',
        protocol: 'openai-responses',
        baseUrl: '',
        apiKey: 'sk-other-key',
        enabled: true,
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
        aad: buildCommentWebhookSecretAad('default'),
      }),
    ).toBe('https://hooks.example.com/ok')
  })

  it('空库一次性示例数据引导支持分阶段补种画廊且删除后不复活', async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'nim-bootstrap-seed-'))

    const first = await bootstrapDatabaseSeed(db, {
      canSeedGallery: false,
    })
    expect(first.coreSeeded).toBe(true)
    expect(first.gallerySeeded).toBe(false)
    expect(first.importedPosts).toBeGreaterThanOrEqual(2)

    const postsBeforeDelete = await createPostStore(db).listPublishedPosts()
    expect(postsBeforeDelete.length).toBeGreaterThanOrEqual(2)
    const siteConfig = await createSiteStore(db).getConfig()
    expect(siteConfig.projects.length).toBeGreaterThan(0)

    // 管理员删掉其中一篇文章后，再次执行引导也不会复活。
    await db.delete(posts).where(eq(posts.id, postsBeforeDelete[0].id))
    const storage = createFileMediaStorage(join(dataDir, 'media'))
    const second = await bootstrapDatabaseSeed(db, {
      canSeedGallery: true,
      storage,
    })
    expect(second.coreSeeded).toBe(false)
    expect(second.gallerySeeded).toBe(true)
    expect(second.importedGallery).toBeGreaterThanOrEqual(3)

    const postsAfterSecond = await createPostStore(db).listPublishedPosts()
    expect(postsAfterSecond).toHaveLength(postsBeforeDelete.length - 1)

    // 管理员删除画廊条目后，再次执行也不会重新写入示例画廊。
    const gallery = createGalleryStore(db)
    const initialPhotos = await gallery.listPublished()
    expect(initialPhotos.length).toBeGreaterThanOrEqual(3)
    await gallery.remove(initialPhotos[0].id)

    const third = await bootstrapDatabaseSeed(db, {
      canSeedGallery: true,
      storage,
    })
    expect(third.coreSeeded).toBe(false)
    expect(third.gallerySeeded).toBe(false)
    expect(await gallery.listPublished()).toHaveLength(initialPhotos.length - 1)
  })
})
