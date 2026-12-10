// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mediaAssets } from './schema'
import { type ManagedDatabase } from '@/lib/server/database'
import {
  getMediaStorageSettingsView,
  resolveConfiguredS3Config,
  saveMediaStorageSettings,
  testMediaStorageConnection,
} from './credentials-storage'
import { createMediaStore } from './store'
import { createFileMediaStorage } from './storage'
import { prepareMediaUpload } from './upload'
import { createTestImage } from '@/test/media-fixtures'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'

let shared: SharedTestDatabase
let directory: string
let database: ManagedDatabase
let png: Buffer

beforeAll(async () => {
  shared = await startSharedTestDatabase()
  png = await createTestImage()
})

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'nim-media-store-'))
  await shared.reset()
  database = await shared.open()
})

afterEach(async () => {
  await database?.close()
  vi.unstubAllEnvs()
  if (directory) rmSync(directory, { recursive: true, force: true })
})

afterAll(async () => {
  await shared?.close()
})

async function prepared(id: string = randomUUID(), bytes: Uint8Array = png) {
  const result = await prepareMediaUpload({ id, originalName: 'photo.png', declaredType: 'image/png', bytes })
  if (result.status !== 'success') throw new Error(result.message)
  return result.value
}

function store() {
  return createMediaStore(database, createFileMediaStorage(join(directory, 'media')))
}

describe('媒体上传', () => {
  it('重复上传保持媒体身份、不可变内容与首次时间', async () => {
    const media = store()
    const input = await prepared()
    const first = await media.upload(input)
    expect(first).toMatchObject({ status: 'success', value: { id: input.id, state: 'ready' } })
    expect(await media.upload(input)).toEqual(first)
    expect((await media.get(input.id))?.sha256).toBe(input.sha256)
  })

  it('同 ID 不同显示内容冲突，不覆盖原元数据和文件', async () => {
    const media = store()
    const first = await prepared()
    const different = await prepared(first.id, await createTestImage('png', '#123456'))
    await media.upload(first)
    expect(await media.upload(different)).toEqual({ status: 'conflict' })
    expect((await media.get(first.id))?.sha256).toBe(first.sha256)
  })

  it('同一图片并发重试最终指向同一份已完成内容', async () => {
    const media = store()
    const input = await prepared()
    const [first, second] = await Promise.all([media.upload(input), media.upload(input)])
    expect(first).toMatchObject({ status: 'success', value: { state: 'ready' } })
    expect(second).toEqual(first)
    expect(await database.select().from(mediaAssets)).toHaveLength(1)
  })

  it('文件写入失败保留可重试的 pending 身份', async () => {
    const input = await prepared()
    const failed = createMediaStore(database, {
      async put() { throw new Error('Disk unavailable') },
      async read() { return null },
      async remove() {},
    })
    await expect(failed.upload(input)).rejects.toThrow('Disk unavailable')
    expect((await failed.get(input.id))?.state).toBe('pending')
    expect(await store().upload(input)).toMatchObject({ status: 'success', value: { state: 'ready' } })
  })

  it('文件已写入而元数据提交失败后，可用同一上传身份核对并完成', async () => {
    const input = await prepared()
    await database.execute(sql`
      CREATE OR REPLACE FUNCTION reject_media_ready() RETURNS TRIGGER AS $$
      BEGIN RAISE EXCEPTION 'Metadata unavailable'; END;
      $$ LANGUAGE plpgsql;
    `)
    await database.execute(sql`
      CREATE TRIGGER fail_media_ready BEFORE UPDATE ON media_assets
      FOR EACH ROW EXECUTE FUNCTION reject_media_ready();
    `)
    const media = store()
    await expect(media.upload(input)).rejects.toMatchObject({
      cause: { message: expect.stringContaining('Metadata unavailable') },
    })
    expect((await media.get(input.id))?.state).toBe('pending')
    await database.execute(sql`DROP TRIGGER fail_media_ready ON media_assets`)
    await database.execute(sql`DROP FUNCTION reject_media_ready()`)
    expect(await media.upload(input)).toMatchObject({ status: 'success', value: { state: 'ready' } })
  })

  it('加密保存 R2/S3 连接凭据，修改非密钥字段时不覆盖原加密密钥，且视图层永不返回明文', async () => {
    const masterSecret = 'test-auth-secret-32-chars-minimum!'
    const saved = await saveMediaStorageSettings(
      database,
      {
        mode: 's3',
        bucket: 'nimora-media',
        region: 'auto',
        endpoint: 'https://account.r2.cloudflarestorage.com',
        accessKeyId: 'r2-access-key',
        secretAccessKey: 'super-secret-value-9988',
        keyPrefix: 'media',
        forcePathStyle: false,
      },
      { masterSecret },
    )
    expect(saved.activeMode).toBe('s3')
    expect(saved.hasSecretAccessKey).toBe(true)
    expect(saved.secretAccessKeyMask).toBe('••••9988')
    expect(JSON.stringify(saved)).not.toContain('super-secret-value-9988')

    const updated = await saveMediaStorageSettings(
      database,
      {
        mode: 's3',
        bucket: 'nimora-media-v2',
        region: 'auto',
        endpoint: 'https://account.r2.cloudflarestorage.com',
        accessKeyId: 'r2-access-key',
        keyPrefix: 'uploads',
        forcePathStyle: true,
      },
      { masterSecret },
    )
    expect(updated.bucket).toBe('nimora-media-v2')
    expect(updated.hasSecretAccessKey).toBe(true)

    expect(await resolveConfiguredS3Config(database, masterSecret)).toEqual({
      bucket: 'nimora-media-v2',
      region: 'auto',
      endpoint: 'https://account.r2.cloudflarestorage.com',
      accessKeyId: 'r2-access-key',
      secretAccessKey: 'super-secret-value-9988',
      keyPrefix: 'uploads',
      forcePathStyle: true,
    })
    expect((await getMediaStorageSettingsView(database)).bucket).toBe('nimora-media-v2')
  })

  it('无持久盘环境下禁止切换为 local 存储，且测试连接支持验证写入读取删除探针', async () => {
    vi.stubEnv('NIMORA_DEPLOY_MODE', 'serverless')
    const masterSecret = 'test-auth-secret-serverless'

    await expect(
      saveMediaStorageSettings(
        database,
        { mode: 'local', bucket: '', region: 'auto', endpoint: '', accessKeyId: '', keyPrefix: 'media', forcePathStyle: false },
        { masterSecret },
      ),
    ).rejects.toThrow('serverless')

    const send = vi.fn(async (command: { constructor: { name: string } }) => {
      if (command.constructor.name === 'GetObjectCommand') {
        return { Body: { transformToByteArray: async () => new Uint8Array([1, 2, 3]) } }
      }
      return {}
    })

    const probe = await testMediaStorageConnection(
      database,
      {
        mode: 's3',
        bucket: 'test-bucket',
        region: 'auto',
        endpoint: 'https://r2.example.com',
        accessKeyId: 'ak-1',
        secretAccessKey: 'sk-1234567890',
        keyPrefix: 'media',
        forcePathStyle: false,
      },
      {
        masterSecret,
        createClient: () => ({ send }),
      },
    )
    expect(probe.ok).toBe(true)
    expect(send).toHaveBeenCalledTimes(3)
  })
})
