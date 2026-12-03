import { createHash } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { unstable_rethrow } from 'next/navigation'
import sharp from 'sharp'
import { z } from 'zod'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { hasAllowedOrigin } from '@/lib/server/request-guards'
import { revalidateMediaMutation } from '@/lib/server/revalidate'
import { withAdmin } from '@/modules/auth/server/admin'
import {
  MAX_MEDIA_IMAGE_PIXELS,
  MAX_MEDIA_UPLOAD_BYTES,
  mediaAssetSchema,
  mediaIdSchema,
  mediaUploadResponseSchema,
} from '@/modules/media/model'
import {
  deleteRawS3MediaObject,
  readRawS3MediaObject,
} from '@/modules/media/server/s3-storage'
import { mediaAssets } from '@/modules/media/server/schema'
import { resolveConfiguredS3Config } from '@/modules/media/server/storage-settings'

export const runtime = 'nodejs'

const finalizeRequestSchema = z.object({
  id: mediaIdSchema,
  originalName: z.string().trim().min(1).max(200),
})

function sanitizeOriginalName(value: string): string | null {
  const base = value.split(/[\\/]/).at(-1)?.normalize('NFC').trim()
  return base && base.length <= 200 && !/[\u0000-\u001f\u007f]/.test(base) ? base : null
}

function jsonError(message: string, status: number) {
  return Response.json({ status: 'error', message }, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  try {
    if (!hasAllowedOrigin(request)) {
      return jsonError('This upload request is not allowed.', 403)
    }
    if (!isDatabaseConfigured()) {
      return jsonError('Database (DATABASE_URL) is not configured.', 503)
    }

    const authorized = await withAdmin(async () => {
      let body: unknown
      try {
        body = await request.json()
      } catch {
        return jsonError('Invalid JSON payload.', 400)
      }
      const parsed = finalizeRequestSchema.safeParse(body)
      if (!parsed.success) {
        return jsonError(parsed.error.issues[0]?.message ?? 'Invalid finalize payload.', 400)
      }

      const cleanName = sanitizeOriginalName(parsed.data.originalName)
      if (!cleanName) {
        return jsonError('The image filename is invalid.', 400)
      }

      return withDatabase(async database => {
        // 先检查数据库记录状态，严禁对已 ready 资产执行任何对象删除操作（阻断 TOCTOU 误删）
        const [existingAsset] = await database
          .select({ id: mediaAssets.id, state: mediaAssets.state })
          .from(mediaAssets)
          .where(eq(mediaAssets.id, parsed.data.id))
          .limit(1)
        if (existingAsset?.state === 'ready') {
          return jsonError('This upload ID already belongs to a finalized image.', 409)
        }

        const s3Config = await resolveConfiguredS3Config(database)
        if (!s3Config) {
          return jsonError('Object storage is not configured.', 503)
        }

        const assetRef = { id: parsed.data.id, mediaType: 'image/webp' as const }
        const fetched = await readRawS3MediaObject(s3Config, assetRef)
        if (fetched.status === 'missing') {
          return jsonError('Uploaded image object was not found in object storage.', 404)
        }
        if (fetched.status === 'too_large') {
          await deleteRawS3MediaObject(s3Config, assetRef)
          return jsonError(`Images must be ${MAX_MEDIA_UPLOAD_BYTES / 1024 / 1024} MiB or smaller.`, 413)
        }

        let width = 0
        let height = 0
        try {
          const decoded = sharp(fetched.bytes, {
            animated: true,
            failOn: 'warning',
            limitInputPixels: MAX_MEDIA_IMAGE_PIXELS,
          })
          const metadata = await decoded.metadata()
          const frameHeight = metadata.pageHeight ?? metadata.height
          if (metadata.format !== 'webp' || !metadata.width || !frameHeight) {
            await deleteRawS3MediaObject(s3Config, assetRef)
            return jsonError('Direct upload object must be a valid WebP image.', 400)
          }
          if (metadata.exif) {
            await deleteRawS3MediaObject(s3Config, assetRef)
            return jsonError('Direct upload image must not contain EXIF metadata.', 400)
          }
          if (metadata.width * frameHeight > MAX_MEDIA_IMAGE_PIXELS) {
            await deleteRawS3MediaObject(s3Config, assetRef)
            return jsonError('The image dimensions exceed the 40 megapixel limit.', 400)
          }
          // 强制全像素解码验证完整性（防截断或畸形尾随帧）
          await decoded.stats()
          width = metadata.width
          height = frameHeight
        } catch {
          await deleteRawS3MediaObject(s3Config, assetRef)
          return jsonError('The uploaded WebP object is invalid or corrupted.', 400)
        }

        const sha256 = createHash('sha256').update(fetched.bytes).digest('hex')
        const record = mediaAssetSchema.parse({
          id: parsed.data.id,
          originalName: cleanName,
          mediaType: 'image/webp',
          byteSize: fetched.bytes.byteLength,
          width,
          height,
          sha256,
          state: 'ready',
          createdAt: new Date().toISOString(),
        })

        const outcome = await database.transaction(async tx => {
          const inserted = await tx
            .insert(mediaAssets)
            .values(record)
            .onConflictDoNothing({ target: mediaAssets.id })
            .returning()
          if (inserted.length > 0) {
            return { status: 'success' as const, value: inserted[0] }
          }

          const [existing] = await tx
            .select()
            .from(mediaAssets)
            .where(eq(mediaAssets.id, parsed.data.id))
            .for('update')
          if (!existing) return { status: 'conflict' as const }
          if (
            existing.sha256 !== record.sha256 ||
            existing.byteSize !== record.byteSize ||
            existing.mediaType !== record.mediaType
          ) {
            return { status: 'conflict' as const }
          }
          if (existing.state !== 'ready') {
            const [ready] = await tx
              .update(mediaAssets)
              .set({ state: 'ready' })
              .where(eq(mediaAssets.id, parsed.data.id))
              .returning()
            return { status: 'success' as const, value: ready ?? existing }
          }
          return { status: 'success' as const, value: existing }
        })

        if (outcome.status === 'conflict') {
          return jsonError('This upload ID already belongs to a different image.', 409)
        }

        revalidateMediaMutation()
        return Response.json(
          mediaUploadResponseSchema.parse({
            status: 'success',
            media: {
              id: outcome.value.id,
              originalName: outcome.value.originalName,
              mediaType: outcome.value.mediaType,
              width: outcome.value.width,
              height: outcome.value.height,
              url: routes.media(outcome.value.id),
            },
          }),
          { status: 200, headers: { 'Cache-Control': 'no-store' } },
        )
      })
    })

    if (!authorized.authorized) {
      return jsonError('Sign in to upload images.', 401)
    }
    return authorized.value
  } catch (error) {
    unstable_rethrow(error)
    console.error('[media:finalize] Failed to finalize direct upload:', error)
    return jsonError('Could not confirm the direct image upload. Retry the same file.', 500)
  }
}
