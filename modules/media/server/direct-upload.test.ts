// @vitest-environment node
import { createHash, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { closeDatabaseConnections, openDatabase } from '@/lib/server/database'
import { getAdminSession } from '@/modules/auth/server/auth'
import { createTestAdminSession } from '@/test/admin-session'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { POST as presignPost } from '@/app/api/admin/media/presign/route'
import { POST as finalizePost } from '@/app/api/admin/media/finalize/route'
import { migrateLocalMediaToS3 } from './migrate-s3'
import * as s3StorageModule from './s3-storage'
import { createPresignedS3PutUrl } from './s3-storage'
import { createFileMediaStorage, type MediaStorage } from './storage'
import { saveMediaStorageSettings } from './credentials-storage'
import { createMediaStore } from './store'

vi.mock('@/modules/auth/server/auth', () => ({ getAdminSession: vi.fn() }))

let shared: SharedTestDatabase
let dbUrl: string
const ORIGIN = 'http://localhost:3000'
const MASTER_SECRET = 'media-direct-upload-test-secret-0123'

beforeAll(async () => {
  shared = await startSharedTestDatabase()
  dbUrl = shared.url
})

beforeEach(async () => {
  await shared.reset()
  vi.stubEnv('DATABASE_URL', dbUrl)
  vi.stubEnv('SITE_URL', ORIGIN)
  vi.stubEnv('AUTH_SECRET', MASTER_SECRET)
  vi.mocked(getAdminSession).mockReset().mockResolvedValue(createTestAdminSession())
})

afterEach(async () => {
  await closeDatabaseConnections()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

afterAll(async () => {
  await shared?.close()
})

async function makeValidWebpBytes(): Promise<Uint8Array> {
  const buf = await sharp({
    create: { width: 16, height: 12, channels: 4, background: { r: 24, g: 120, b: 200, alpha: 1 } },
  })
    .webp({ lossless: true })
    .toBuffer()
  return new Uint8Array(buf)
}

describe('对象存储 SigV4 预签名直传与本地迁移（direct-upload & migrate-s3）', () => {
  it('createPresignedS3PutUrl 为 Cloudflare R2 与标准 AWS S3 生成规范 SigV4 预签名 URL', () => {
    const id = '11111111-1111-4111-8111-111111111111'
    const fixedDate = new Date('2026-12-01T12:00:00.000Z')

    const r2 = createPresignedS3PutUrl(
      {
        bucket: 'nimora-media',
        region: 'auto',
        endpoint: 'https://acct123.r2.cloudflarestorage.com',
        accessKeyId: 'AKIA_TEST_R2',
        secretAccessKey: 'SECRET_TEST_R2',
        keyPrefix: 'media',
        forcePathStyle: false,
      },
      { id, mediaType: 'image/webp', expiresInSeconds: 300, now: fixedDate },
    )
    const r2Url = new URL(r2.url)
    expect(r2Url.origin).toBe('https://acct123.r2.cloudflarestorage.com')
    expect(r2Url.pathname).toBe(`/nimora-media/media/${id}.webp`)
    expect(r2Url.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256')
    expect(r2Url.searchParams.get('X-Amz-Credential')).toBe('AKIA_TEST_R2/20261201/auto/s3/aws4_request')
    expect(r2Url.searchParams.get('X-Amz-Date')).toBe('20261201T120000Z')
    expect(r2Url.searchParams.get('X-Amz-Expires')).toBe('300')
    expect(r2Url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-type;host')
    expect(r2Url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/)

    const aws = createPresignedS3PutUrl(
      {
        bucket: 'my-bucket',
        region: 'us-east-1',
        accessKeyId: 'AKIA_AWS',
        secretAccessKey: 'SECRET_AWS',
        keyPrefix: '',
      },
      { id, mediaType: 'image/webp', now: fixedDate },
    )
    const awsUrl = new URL(aws.url)
    expect(awsUrl.origin).toBe('https://my-bucket.s3.us-east-1.amazonaws.com')
    expect(awsUrl.pathname).toBe(`/${id}.webp`)
  })

  it('未启用 S3 时 presign 返回 fallback；启用 S3 后签发预签名 URL 并由 finalize 校验 WebP 魔数与落库，坏文件自动清理', async () => {
    const id = randomUUID()
    const makeReq = (path: string, body: unknown) =>
      new Request(`${ORIGIN}${path}`, {
        method: 'POST',
        headers: { origin: ORIGIN, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })

    // 本地磁盘模式下 presign 自动回退服务端通道
    const fallbackRes = await presignPost(
      makeReq('/api/admin/media/presign', {
        id,
        originalName: 'photo.jpg',
        byteSize: 2048,
        mediaType: 'image/webp',
      }),
    )
    expect(fallbackRes.status).toBe(200)
    expect(await fallbackRes.json()).toEqual({ status: 'fallback', mode: 'server' })

    // 在数据库中开启 S3/R2 存储配置
    const db = await openDatabase(dbUrl)
    try {
      await saveMediaStorageSettings(
        db,
        {
          mode: 's3',
          bucket: 'nimora-r2',
          region: 'auto',
          endpoint: 'https://demo.r2.cloudflarestorage.com',
          accessKeyId: 'AKIA_DEMO',
          secretAccessKey: 'secret-demo-key',
          keyPrefix: 'media',
          forcePathStyle: true,
        },
        { masterSecret: MASTER_SECRET },
      )
    } finally {
      await db.close()
    }

    const presignRes = await presignPost(
      makeReq('/api/admin/media/presign', {
        id,
        originalName: 'photo.jpg',
        byteSize: 2048,
        mediaType: 'image/webp',
      }),
    )
    expect(presignRes.status).toBe(200)
    const presignJson = (await presignRes.json()) as { status: string; uploadUrl: string; key: string }
    expect(presignJson.status).toBe('presigned')
    expect(presignJson.key).toBe(`media/${id}.webp`)
    expect(presignJson.uploadUrl).toContain('X-Amz-Signature=')

    // 模拟损坏非 WebP 字节直传：finalize 拒绝并调用删除清理
    const deleteSpy = vi.spyOn(s3StorageModule, 'deleteRawS3MediaObject').mockResolvedValue(undefined)
    vi.spyOn(s3StorageModule, 'readRawS3MediaObject').mockResolvedValueOnce({
      status: 'ok',
      bytes: new Uint8Array(Buffer.from('not-a-webp-image')),
    })
    const badFinalize = await finalizePost(
      makeReq('/api/admin/media/finalize', { id, originalName: 'evil.webp' }),
    )
    expect(badFinalize.status).toBe(400)
    expect(deleteSpy).toHaveBeenCalledTimes(1)

    // 模拟合法 WebP 字节直传：finalize 计算 SHA-256、尺寸并落库 ready
    const validWebp = await makeValidWebpBytes()
    vi.spyOn(s3StorageModule, 'readRawS3MediaObject').mockResolvedValueOnce({
      status: 'ok',
      bytes: validWebp,
    })
    const okFinalize = await finalizePost(
      makeReq('/api/admin/media/finalize', { id, originalName: 'hero.png' }),
    )
    expect(okFinalize.status).toBe(200)
    const okJson = (await okFinalize.json()) as {
      status: string
      media: { id: string; width: number; height: number; mediaType: string }
    }
    expect(okJson.status).toBe('success')
    expect(okJson.media).toMatchObject({ id, width: 16, height: 12, mediaType: 'image/webp' })

    // 已 ready 的 ID 再次 presign 返回 409 冲突
    const dupPresign = await presignPost(
      makeReq('/api/admin/media/presign', {
        id,
        originalName: 'hero.png',
        byteSize: 2048,
        mediaType: 'image/webp',
      }),
    )
    expect(dupPresign.status).toBe(409)
  })

  it('migrateLocalMediaToS3 批量校验本地文件哈希并幂等迁移至 S3', async () => {
    const localDir = mkdtempSync(join(tmpdir(), 'nimora-migrate-media-'))
    const db = await openDatabase(dbUrl)
    try {
      const localStorage = createFileMediaStorage(localDir)
      const store = createMediaStore(db, localStorage)
      const bytes = await makeValidWebpBytes()
      const sha256 = createHash('sha256').update(bytes).digest('hex')
      const assetId = randomUUID()

      const uploaded = await store.upload({
        id: assetId,
        originalName: 'sample.webp',
        mediaType: 'image/webp',
        byteSize: bytes.byteLength,
        width: 16,
        height: 12,
        sha256,
        bytes,
      })
      expect(uploaded.status).toBe('success')

      // 内存模拟目标 S3 存储
      const remoteObjects = new Map<string, Uint8Array>()
      const mockS3: MediaStorage = {
        async put(asset, payload) {
          const existing = remoteObjects.get(asset.id)
          if (existing) {
            const existingHash = createHash('sha256').update(existing).digest('hex')
            return existingHash === asset.sha256 ? 'existing' : 'conflict'
          }
          remoteObjects.set(asset.id, new Uint8Array(payload))
          return 'created'
        },
        async read(asset) {
          return remoteObjects.get(asset.id) ?? null
        },
        async remove(asset) {
          remoteObjects.delete(asset.id)
        },
      }

      const first = await migrateLocalMediaToS3({ database: db, localDir, s3Storage: mockS3 })
      expect(first).toMatchObject({ total: 1, migrated: 1, alreadyInS3: 0, missingLocal: 0, conflicts: 0, failed: 0 })
      expect(remoteObjects.has(assetId)).toBe(true)

      // 二次重跑幂等跳过
      const second = await migrateLocalMediaToS3({ database: db, localDir, s3Storage: mockS3 })
      expect(second).toMatchObject({ total: 1, migrated: 0, alreadyInS3: 1, missingLocal: 0, conflicts: 0, failed: 0 })
    } finally {
      await db.close()
      rmSync(localDir, { recursive: true, force: true })
    }
  })
})
