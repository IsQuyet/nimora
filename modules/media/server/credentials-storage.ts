import { randomUUID } from 'node:crypto'
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { eq } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { validateOutboundEndpointUrl } from '@/lib/server/outbound-url'
import { resolvePlatformEnvironment } from '@/lib/server/platform'
import { UserFacingError } from '@/lib/server/user-facing-error'
import {
  decryptStoredSecret,
  encryptStoredSecret,
  hasEncryptionSecret,
  maskSecret,
} from '@/modules/auth/server/secret-crypto'
import {
  mediaStorageSettingsInputSchema,
  type MediaStorageSettingsInput,
  type MediaStorageSettingsView,
} from '../model'
import { createS3MediaStorage, type S3MediaStorageConfig } from './s3-storage'
import { mediaStorageSettings } from './schema'

const MEDIA_STORAGE_SETTINGS_KEY = 'default'
export const MEDIA_STORAGE_SECRET_CONTEXT = 'media:storage:v1'

export function buildMediaStorageSecretAad(key: string): string {
  return `storage:${key}`
}

export type MediaStorageConnectionResult = {
  ok: boolean
  message: string
}

async function getRow(database: AppDatabase) {
  const [row] = await database
    .select()
    .from(mediaStorageSettings)
    .where(eq(mediaStorageSettings.key, MEDIA_STORAGE_SETTINGS_KEY))
    .limit(1)
  return row ?? null
}

function buildSettingsView(
  row: typeof mediaStorageSettings.$inferSelect | null,
): MediaStorageSettingsView {
  const platform = resolvePlatformEnvironment()
  const hasS3Config = Boolean(row && row.mode === 's3' && row.bucket && row.accessKeyId && row.encryptedSecretAccessKey)
  const activeMode = hasS3Config
    ? 's3'
    : platform.hasPersistentDisk
      ? 'local'
      : 'unconfigured'

  return {
    deployMode: platform.deployMode,
    hasPersistentDisk: platform.hasPersistentDisk,
    encryptionReady: hasEncryptionSecret(),
    activeMode,
    mode: row?.mode ?? (platform.hasPersistentDisk ? 'local' : 's3'),
    bucket: row?.bucket ?? '',
    region: row?.region || 'auto',
    endpoint: row?.endpoint ?? '',
    accessKeyId: row?.accessKeyId ?? '',
    hasSecretAccessKey: Boolean(row?.encryptedSecretAccessKey),
    secretAccessKeyMask: row?.secretAccessKeyMask ?? '',
    keyPrefix: row?.keyPrefix || 'media',
    forcePathStyle: row?.forcePathStyle ?? false,
    updatedAt: row?.updatedAt ?? null,
  }
}

export async function getMediaStorageSettingsView(database: AppDatabase): Promise<MediaStorageSettingsView> {
  return buildSettingsView(await getRow(database))
}

export async function resolveConfiguredS3Config(
  database: AppDatabase,
  masterSecret?: string | null,
): Promise<S3MediaStorageConfig | null> {
  const row = await getRow(database)
  if (!row || row.mode !== 's3' || !row.bucket || !row.accessKeyId || !row.encryptedSecretAccessKey) {
    return null
  }
  const secretAccessKey = decryptStoredSecret(
    row.encryptedSecretAccessKey,
    MEDIA_STORAGE_SECRET_CONTEXT,
    masterSecret,
    { aad: `storage:${MEDIA_STORAGE_SETTINGS_KEY}` },
  )
  return {
    bucket: row.bucket,
    region: row.region || 'auto',
    endpoint: row.endpoint || undefined,
    accessKeyId: row.accessKeyId,
    secretAccessKey,
    keyPrefix: row.keyPrefix || 'media',
    forcePathStyle: row.forcePathStyle,
  }
}

export async function createConfiguredS3Storage(database: AppDatabase, masterSecret?: string | null) {
  const config = await resolveConfiguredS3Config(database, masterSecret)
  return config ? createS3MediaStorage(config) : null
}

export async function saveMediaStorageSettings(
  database: AppDatabase,
  rawInput: unknown,
  options: { masterSecret?: string | null } = {},
): Promise<MediaStorageSettingsView> {
  const parsedResult = mediaStorageSettingsInputSchema.safeParse(rawInput)
  if (!parsedResult.success) {
    throw new UserFacingError(parsedResult.error.issues[0]?.message ?? '请检查对象存储配置后再试。')
  }
  const parsed = parsedResult.data
  const platform = resolvePlatformEnvironment()
  if (parsed.mode === 'local' && !platform.hasPersistentDisk) {
    throw new UserFacingError('无持久化本地磁盘环境（serverless）仅支持配置 S3 / R2 对象存储。')
  }

  const existing = await getRow(database)
  const newSecret = parsed.secretAccessKey?.trim() || ''
  let encryptedSecretAccessKey = existing?.encryptedSecretAccessKey ?? ''
  let secretAccessKeyMask = existing?.secretAccessKeyMask ?? ''

  if (newSecret) {
    encryptedSecretAccessKey = encryptStoredSecret(
      newSecret,
      MEDIA_STORAGE_SECRET_CONTEXT,
      options.masterSecret,
      { aad: `storage:${MEDIA_STORAGE_SETTINGS_KEY}` },
    )
    secretAccessKeyMask = maskSecret(newSecret)
  } else if (parsed.mode === 's3' && !encryptedSecretAccessKey) {
    throw new UserFacingError('首次配置 S3 / R2 时必须填写 Secret Access Key。')
  }

  const now = new Date().toISOString()
  const record = {
    key: MEDIA_STORAGE_SETTINGS_KEY,
    mode: parsed.mode,
    bucket: parsed.bucket,
    region: parsed.region || 'auto',
    endpoint: parsed.endpoint || null,
    accessKeyId: parsed.accessKeyId,
    encryptedSecretAccessKey,
    secretAccessKeyMask,
    keyPrefix: parsed.keyPrefix || 'media',
    forcePathStyle: parsed.forcePathStyle,
    updatedAt: now,
  }

  await database
    .insert(mediaStorageSettings)
    .values(record)
    .onConflictDoUpdate({
      target: mediaStorageSettings.key,
      set: {
        mode: record.mode,
        bucket: record.bucket,
        region: record.region,
        endpoint: record.endpoint,
        accessKeyId: record.accessKeyId,
        encryptedSecretAccessKey: record.encryptedSecretAccessKey,
        secretAccessKeyMask: record.secretAccessKeyMask,
        keyPrefix: record.keyPrefix,
        forcePathStyle: record.forcePathStyle,
        updatedAt: record.updatedAt,
      },
    })

  return buildSettingsView(record)
}

export async function testMediaStorageConnection(
  database: AppDatabase,
  rawInput: MediaStorageSettingsInput | unknown,
  options: {
    masterSecret?: string | null
    createClient?: (config: S3MediaStorageConfig) => Pick<S3Client, 'send'>
  } = {},
): Promise<MediaStorageConnectionResult> {
  const parsed = mediaStorageSettingsInputSchema.safeParse(rawInput)
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? '存储配置格式不正确。' }
  }

  const input = parsed.data
  if (input.mode === 'local') {
    return resolvePlatformEnvironment().hasPersistentDisk
      ? { ok: true, message: '当前环境具备持久化本地盘，本地媒体存储可用。' }
      : { ok: false, message: 'Serverless 环境没有持久化本地盘，请切换为 S3 / R2 对象存储。' }
  }

  if (input.endpoint) {
    const checkedEndpoint = validateOutboundEndpointUrl(input.endpoint)
    if (!checkedEndpoint.ok) {
      return { ok: false, message: checkedEndpoint.message }
    }
  }

  const existing = await getRow(database)
  let secretAccessKey = input.secretAccessKey?.trim() || ''
  if (!secretAccessKey) {
    if (!existing?.encryptedSecretAccessKey) {
      return { ok: false, message: '请填写 Secret Access Key 后再测试连接。' }
    }
    const storedEndpoint = (existing.endpoint ?? '').trim()
    if ((input.endpoint ?? '').trim() !== storedEndpoint) {
      return {
        ok: false,
        message: '更改 Endpoint 后请重新填写 Secret Access Key 或先保存配置再测试连接。',
      }
    }
    try {
      secretAccessKey = decryptStoredSecret(
        existing.encryptedSecretAccessKey,
        MEDIA_STORAGE_SECRET_CONTEXT,
        options.masterSecret,
        { aad: `storage:${MEDIA_STORAGE_SETTINGS_KEY}` },
      )
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : '无法解密已保存的 Secret Access Key。',
      }
    }
  }

  const config: S3MediaStorageConfig = {
    bucket: input.bucket,
    region: input.region || 'auto',
    endpoint: input.endpoint || undefined,
    accessKeyId: input.accessKeyId,
    secretAccessKey,
    keyPrefix: input.keyPrefix || 'media',
    forcePathStyle: input.forcePathStyle,
  }

  const client = options.createClient
    ? options.createClient(config)
    : new S3Client({
        region: config.region,
        endpoint: config.endpoint,
        forcePathStyle: config.forcePathStyle,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
      })

  const normalizedPrefix = (config.keyPrefix ?? 'media').replace(/^\/+|\/+$/g, '')
  const probeKey = normalizedPrefix
    ? `${normalizedPrefix}/.nimora-probe-${randomUUID()}.txt`
    : `.nimora-probe-${randomUUID()}.txt`
  const payload = Buffer.from('nimora-storage-probe', 'utf8')

  try {
    await client.send(new PutObjectCommand({
      Bucket: config.bucket,
      Key: probeKey,
      Body: payload,
      ContentType: 'text/plain',
    }))
    const fetched = await client.send(new GetObjectCommand({
      Bucket: config.bucket,
      Key: probeKey,
    }))
    await fetched.Body?.transformToByteArray()
    await client.send(new DeleteObjectCommand({
      Bucket: config.bucket,
      Key: probeKey,
    }))
    return {
      ok: true,
      message: `已成功验证存储桶 ${config.bucket} 的写入、读取与删除权限。`,
    }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? `连接存储桶失败：${error.message}` : '连接存储桶失败。',
    }
  }
}
