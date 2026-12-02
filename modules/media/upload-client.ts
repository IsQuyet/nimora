import { routes } from '@/lib/routes'
import { MAX_MEDIA_UPLOAD_BYTES, mediaUploadResponseSchema, type MediaUploadResponse } from './model'

export type UploadedMedia = Extract<MediaUploadResponse, { status: 'success' }>['media']

type PresignResponse =
  | { status: 'fallback'; mode: 'server' }
  | {
      status: 'presigned'
      uploadUrl: string
      method: 'PUT'
      headers: Record<string, string>
      key: string
      expiresInSeconds: number
    }
  | { status: 'error'; message: string }

function canAttemptBrowserWebpTranscode(file: File): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof createImageBitmap === 'function' &&
    file.type !== 'image/gif'
  )
}

/**
 * 浏览器端 Canvas 重编码为 WebP，自然剥离全部 EXIF / GPS 元数据并压低体积。
 * 动图（GIF）跳过浏览器端静态化，交由服务端 sharp 保留动画帧。
 */
async function transcodeToCleanWebp(file: File): Promise<Blob | null> {
  if (!canAttemptBrowserWebpTranscode(file)) return null

  let bitmap: ImageBitmap | null = null
  try {
    bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')
    if (!context) return null
    context.drawImage(bitmap, 0, 0)
    const blob = await new Promise<Blob | null>(resolve => {
      canvas.toBlob(result => resolve(result), 'image/webp', 0.92)
    })
    if (!blob || blob.type !== 'image/webp' || blob.size === 0 || blob.size > MAX_MEDIA_UPLOAD_BYTES) {
      return null
    }
    return blob
  } catch {
    return null
  } finally {
    bitmap?.close()
  }
}

async function uploadViaServerEndpoint({
  id,
  file,
  signal,
}: {
  id: string
  file: File
  signal?: AbortSignal
}): Promise<UploadedMedia> {
  const form = new FormData()
  form.set('id', id)
  form.set('file', file)
  const response = await fetch(routes.admin.mediaUpload, { method: 'POST', body: form, signal })
  const raw: unknown = await response.json()
  const result = mediaUploadResponseSchema.safeParse(raw)
  if (!result.success) throw new Error('The upload response was invalid.')
  if (!response.ok || result.data.status === 'error') {
    throw new Error(result.data.status === 'error' ? result.data.message : 'Could not upload the image.')
  }
  if (result.data.media.id !== id) {
    throw new Error('The upload response belongs to a different image.')
  }
  return result.data.media
}

/**
 * 将本地选择的图片文件写入媒体库：
 * 1. 当站点启用 S3/R2 且浏览器支持 Canvas WebP 重编码（自动剥离 EXIF）时，优先申请 SigV4 预签名 URL 直传对象存储并回传 finalize 核验落库（绕开 Serverless 4.5MB 请求体限制）；
 * 2. 当站点使用本地磁盘、上传 GIF 动图或直传不可用（如尚未配置 R2 CORS）时，自动无感回退至原有 `/api/admin/media` 服务端处理通道。
 */
export async function uploadMediaFile({
  id,
  file,
  signal,
}: {
  id: string
  file: File
  signal?: AbortSignal
}): Promise<UploadedMedia> {
  if (!canAttemptBrowserWebpTranscode(file)) {
    return uploadViaServerEndpoint({ id, file, signal })
  }

  const cleanWebp = await transcodeToCleanWebp(file)
  if (cleanWebp) {
    let putSucceeded = false
    try {
      const presignRes = await fetch(routes.admin.mediaPresign, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          originalName: file.name,
          byteSize: cleanWebp.size,
          mediaType: 'image/webp',
        }),
        signal,
      })

      if (presignRes.ok) {
        const presign = (await presignRes.json()) as PresignResponse
        if (presign.status === 'presigned') {
          const putRes = await fetch(presign.uploadUrl, {
            method: 'PUT',
            headers: presign.headers,
            body: cleanWebp,
            signal,
          })
          if (putRes.ok) {
            putSucceeded = true
            const finalizeRes = await fetch(routes.admin.mediaFinalize, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                id,
                originalName: file.name,
              }),
              signal,
            })
            const raw: unknown = await finalizeRes.json()
            const parsed = mediaUploadResponseSchema.safeParse(raw)
            if (!parsed.success) throw new Error('The upload finalize response was invalid.')
            if (!finalizeRes.ok || parsed.data.status === 'error') {
              throw new Error(
                parsed.data.status === 'error' ? parsed.data.message : 'Could not finalize the direct image upload.',
              )
            }
            if (parsed.data.media.id !== id) {
              throw new Error('The upload response belongs to a different image.')
            }
            return parsed.data.media
          }
        }
      }
    } catch (error) {
      // 若对象已直传成功但 finalize 失败，直接向用户报错，避免回退服务端通道导致同 ID 哈希冲突（409）
      if (signal?.aborted || putSucceeded) throw error
      // 若 S3/R2 尚未配置浏览器直传 CORS 或预签名阶段异常，平滑回退到服务端上传通道
    }
  }

  return uploadViaServerEndpoint({ id, file, signal })
}
