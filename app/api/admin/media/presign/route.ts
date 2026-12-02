import { eq } from 'drizzle-orm'
import { unstable_rethrow } from 'next/navigation'
import { z } from 'zod'
import { withDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { hasAllowedOrigin } from '@/lib/server/request-guards'
import { withAdmin } from '@/modules/auth/server/admin'
import { MAX_MEDIA_UPLOAD_BYTES, mediaIdSchema } from '@/modules/media/model'
import { createPresignedS3PutUrl } from '@/modules/media/server/s3-storage'
import { mediaAssets } from '@/modules/media/server/schema'
import { resolveConfiguredS3Config } from '@/modules/media/server/storage-settings'

export const runtime = 'nodejs'

const presignRequestSchema = z.object({
  id: mediaIdSchema,
  originalName: z.string().trim().min(1).max(200),
  byteSize: z.number().int().min(1).max(MAX_MEDIA_UPLOAD_BYTES),
  mediaType: z.literal('image/webp'),
})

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
      const parsed = presignRequestSchema.safeParse(body)
      if (!parsed.success) {
        return jsonError(parsed.error.issues[0]?.message ?? 'Invalid presign parameters.', 400)
      }

      return withDatabase(async database => {
        const s3Config = await resolveConfiguredS3Config(database)
        if (!s3Config) {
          return Response.json(
            { status: 'fallback', mode: 'server' },
            { status: 200, headers: { 'Cache-Control': 'no-store' } },
          )
        }

        const [existing] = await database
          .select({ id: mediaAssets.id, state: mediaAssets.state })
          .from(mediaAssets)
          .where(eq(mediaAssets.id, parsed.data.id))
          .limit(1)
        if (existing?.state === 'ready') {
          return jsonError('This upload ID already belongs to a finalized image.', 409)
        }

        const presigned = createPresignedS3PutUrl(s3Config, {
          id: parsed.data.id,
          mediaType: parsed.data.mediaType,
          expiresInSeconds: 300,
        })

        return Response.json(
          {
            status: 'presigned',
            uploadUrl: presigned.url,
            method: 'PUT',
            headers: presigned.headers,
            key: presigned.key,
            expiresInSeconds: presigned.expiresInSeconds,
          },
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
    console.error('[media:presign] Failed to create presigned URL:', error)
    return jsonError('Could not prepare direct object storage upload.', 500)
  }
}
