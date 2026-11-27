// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  closeDatabaseConnections,
  initializeDatabase,
  openDatabase,
  type ManagedDatabase,
} from '@/lib/server/database'
import {
  getMediaStorageSettingsView,
  resolveConfiguredS3Config,
  saveMediaStorageSettings,
  testMediaStorageConnection,
} from './storage-settings'

let directory: string
let filename: string
let database: ManagedDatabase

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'nim-storage-settings-'))
  filename = join(directory, 'pgdata')
  await initializeDatabase(filename)
  database = await openDatabase(filename)
})

afterEach(async () => {
  await database?.close()
  await closeDatabaseConnections()
  vi.unstubAllEnvs()
  if (directory) rmSync(directory, { recursive: true, force: true })
})

describe('媒体存储配置入库与加密', () => {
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

    // 编辑 bucket 但留空 secretAccessKey 时应保留原加密密钥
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

    const resolved = await resolveConfiguredS3Config(database, masterSecret)
    expect(resolved).toEqual({
      bucket: 'nimora-media-v2',
      region: 'auto',
      endpoint: 'https://account.r2.cloudflarestorage.com',
      accessKeyId: 'r2-access-key',
      secretAccessKey: 'super-secret-value-9988',
      keyPrefix: 'uploads',
      forcePathStyle: true,
    })

    const view = await getMediaStorageSettingsView(database)
    expect(view.bucket).toBe('nimora-media-v2')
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
