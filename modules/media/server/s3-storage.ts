import { createHash, createHmac } from 'node:crypto'
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { MAX_MEDIA_UPLOAD_BYTES, mediaIdSchema, mediaImageFormats, mediaTypeSchema, type MediaAsset } from '../model'
import type { MediaStorage } from './storage'

export type S3MediaStorageConfig = {
  bucket: string
  region: string
  endpoint?: string
  accessKeyId: string
  secretAccessKey: string
  keyPrefix?: string
  forcePathStyle?: boolean
}

type S3Sender = Pick<S3Client, 'send'>

function sha256(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex')
}

export function resolveS3ObjectKey(prefix: string, asset: Pick<MediaAsset, 'id' | 'mediaType'>) {
  const id = mediaIdSchema.parse(asset.id)
  const mediaType = mediaTypeSchema.parse(asset.mediaType)
  const format = mediaImageFormats.find(item => item.mediaType === mediaType)
  if (!format) throw new Error('Unsupported media storage format.')
  const normalizedPrefix = prefix.replace(/^\/+|\/+$/g, '')
  return normalizedPrefix ? `${normalizedPrefix}/${id}.${format.extension}` : `${id}.${format.extension}`
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, ch => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`)
}

function encodeS3Path(path: string): string {
  return path
    .split('/')
    .map(segment => encodeRfc3986(segment))
    .join('/')
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest()
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '')
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  }
}

/**
 * 使用纯 `node:crypto` 生成 AWS Signature V4 预签名 PUT URL（兼容 Cloudflare R2、AWS S3 与 MinIO），
 * 供浏览器直传对象存储，绕开 Serverless 函数请求体上限。
 */
export function createPresignedS3PutUrl(
  config: S3MediaStorageConfig,
  input: {
    id: string
    mediaType: MediaAsset['mediaType']
    expiresInSeconds?: number
    now?: Date
  },
): { url: string; key: string; expiresInSeconds: number; headers: { 'Content-Type': string } } {
  const prefix = config.keyPrefix ?? 'media'
  const key = resolveS3ObjectKey(prefix, { id: input.id, mediaType: input.mediaType })
  const expiresInSeconds = Math.min(Math.max(Math.trunc(input.expiresInSeconds ?? 300), 30), 900)
  const { amzDate, dateStamp } = formatAmzDate(input.now ?? new Date())
  const region = config.region.trim() || 'auto'

  let targetUrl: URL
  if (config.endpoint?.trim()) {
    const base = new URL(config.endpoint.trim())
    const basePath = base.pathname.replace(/\/+$/, '')
    const usePathStyle =
      Boolean(config.forcePathStyle) ||
      base.hostname.endsWith('.r2.cloudflarestorage.com') ||
      base.hostname === 'localhost' ||
      base.hostname === '127.0.0.1'
    if (usePathStyle) {
      base.pathname = `${basePath}/${encodeRfc3986(config.bucket)}/${encodeS3Path(key)}`
    } else {
      base.hostname = `${config.bucket}.${base.hostname}`
      base.pathname = `${basePath}/${encodeS3Path(key)}`
    }
    targetUrl = base
  } else {
    targetUrl = new URL(`https://${config.bucket}.s3.${region}.amazonaws.com/${encodeS3Path(key)}`)
  }

  const host = targetUrl.host
  const canonicalUri = targetUrl.pathname
  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`
  const signedHeaders = 'content-type;host'

  const queryParams: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${config.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresInSeconds)],
    ['X-Amz-SignedHeaders', signedHeaders],
  ]
  queryParams.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))

  const canonicalQueryString = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&')

  const canonicalHeaders = `content-type:${input.mediaType}\nhost:${host}\n`
  const canonicalRequest = [
    'PUT',
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n')

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    createHash('sha256').update(canonicalRequest, 'utf8').digest('hex'),
  ].join('\n')

  const kDate = hmacSha256(`AWS4${config.secretAccessKey}`, dateStamp)
  const kRegion = hmacSha256(kDate, region)
  const kService = hmacSha256(kRegion, 's3')
  const kSigning = hmacSha256(kService, 'aws4_request')
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex')

  const finalUrl = `${targetUrl.origin}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`
  return {
    url: finalUrl,
    key,
    expiresInSeconds,
    headers: { 'Content-Type': input.mediaType },
  }
}

/** 读取已直传至对象存储的原始字节（带流式大小上限保护，防缺失 Content-Length 时 OOM），供 finalize 核验图片魔数、尺寸与 SHA-256。 */
export async function readRawS3MediaObject(
  config: S3MediaStorageConfig,
  asset: Pick<MediaAsset, 'id' | 'mediaType'>,
  client: S3Sender = getOrCreateS3Client(config),
): Promise<{ status: 'ok'; bytes: Uint8Array } | { status: 'missing' } | { status: 'too_large' }> {
  const key = resolveS3ObjectKey(config.keyPrefix ?? 'media', asset)
  try {
    const response = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: key }))
    if (typeof response.ContentLength === 'number' && response.ContentLength > MAX_MEDIA_UPLOAD_BYTES) {
      const bodyWithDestroy = response.Body as { destroy?: () => void } | undefined
      bodyWithDestroy?.destroy?.()
      return { status: 'too_large' }
    }
    if (!response.Body) return { status: 'missing' }

    if (typeof response.Body.transformToWebStream === 'function') {
      const reader = response.Body.transformToWebStream().getReader()
      const chunks: Uint8Array[] = []
      let total = 0
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (!value) continue
          total += value.byteLength
          if (total > MAX_MEDIA_UPLOAD_BYTES) {
            await reader.cancel()
            return { status: 'too_large' }
          }
          chunks.push(value)
        }
      } finally {
        reader.releaseLock()
      }
      const combined = new Uint8Array(total)
      let offset = 0
      for (const chunk of chunks) {
        combined.set(chunk, offset)
        offset += chunk.byteLength
      }
      return { status: 'ok', bytes: combined }
    }

    const bytes = await response.Body.transformToByteArray()
    if (bytes.byteLength > MAX_MEDIA_UPLOAD_BYTES) {
      return { status: 'too_large' }
    }
    return { status: 'ok', bytes }
  } catch (error) {
    if (isMissingObject(error)) return { status: 'missing' }
    throw error
  }
}

/** 清理校验失败或孤儿直传对象。 */
export async function deleteRawS3MediaObject(
  config: S3MediaStorageConfig,
  asset: Pick<MediaAsset, 'id' | 'mediaType'>,
  client: S3Sender = getOrCreateS3Client(config),
): Promise<void> {
  const key = resolveS3ObjectKey(config.keyPrefix ?? 'media', asset)
  try {
    await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }))
  } catch (error) {
    if (!isMissingObject(error)) throw error
  }
}

function hasStatusCode(error: unknown, codes: number[], names: string[]) {
  if (!(error instanceof Error)) return false
  const metaStatus = Reflect.get(error, '$metadata')
  const httpStatus = typeof metaStatus === 'object' && metaStatus !== null
    ? Reflect.get(metaStatus, 'httpStatusCode')
    : undefined
  if (typeof httpStatus === 'number' && codes.includes(httpStatus)) return true
  const errorName = error.name
  const code = Reflect.get(error, 'Code') ?? Reflect.get(error, 'code')
  return names.includes(errorName) || (typeof code === 'string' && names.includes(code))
}

function isMissingObject(error: unknown) {
  return hasStatusCode(error, [404], ['NoSuchKey', 'NotFound'])
}

function isPreconditionFailed(error: unknown) {
  return hasStatusCode(error, [409, 412], ['PreconditionFailed', 'ConditionalRequestConflict'])
}

const cachedS3Clients = new Map<string, S3Client>()
const MAX_CACHED_S3_CLIENTS = 8

function getOrCreateS3Client(config: S3MediaStorageConfig): S3Client {
  const fingerprint = createHash('sha256')
    .update(
      JSON.stringify([
        config.region,
        config.endpoint ?? '',
        Boolean(config.forcePathStyle),
        config.accessKeyId,
        config.secretAccessKey,
      ]),
    )
    .digest('hex')

  const existing = cachedS3Clients.get(fingerprint)
  if (existing) return existing

  const created = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  })
  if (cachedS3Clients.size >= MAX_CACHED_S3_CLIENTS) {
    const oldestKey = cachedS3Clients.keys().next().value
    if (oldestKey) {
      cachedS3Clients.get(oldestKey)?.destroy()
      cachedS3Clients.delete(oldestKey)
    }
  }
  cachedS3Clients.set(fingerprint, created)
  return created
}

export function createS3MediaStorage(
  config: S3MediaStorageConfig,
  client: S3Sender = getOrCreateS3Client(config),
): MediaStorage {
  const prefix = config.keyPrefix ?? 'media'

  async function readRaw(key: string): Promise<Uint8Array | null> {
    try {
      const response = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: key }))
      if (!response.Body) return null
      return await response.Body.transformToByteArray()
    } catch (error) {
      if (isMissingObject(error)) return null
      throw error
    }
  }

  return {
    async put(asset, bytes) {
      if (sha256(bytes) !== asset.sha256) throw new Error('Media content hash does not match its metadata.')
      const key = resolveS3ObjectKey(prefix, asset)
      try {
        await client.send(new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          Body: bytes,
          ContentType: asset.mediaType,
          IfNoneMatch: '*',
          Metadata: { sha256: asset.sha256 },
        }))
        return 'created'
      } catch (error) {
        if (!isPreconditionFailed(error)) throw error
        const existing = await readRaw(key)
        if (!existing) throw error
        return sha256(existing) === asset.sha256 ? 'existing' : 'conflict'
      }
    },

    async read(asset) {
      const bytes = await readRaw(resolveS3ObjectKey(prefix, asset))
      if (!bytes) return null
      if (sha256(bytes) !== asset.sha256) throw new Error('Stored media failed its content integrity check.')
      return bytes
    },

    async remove(asset) {
      try {
        await client.send(new DeleteObjectCommand({
          Bucket: config.bucket,
          Key: resolveS3ObjectKey(prefix, asset),
        }))
      } catch (error) {
        if (!isMissingObject(error)) throw error
      }
    },
  }
}
