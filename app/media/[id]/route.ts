import { connection } from 'next/server'
import { unstable_rethrow } from 'next/navigation'
import { mediaIdSchema } from '@/modules/media/model'
import { getAdminSession } from '@/modules/auth/server/auth'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { withDatabase } from '@/lib/server/database'
import { createMediaStore } from '@/modules/media/server/store'
import { createConfiguredMediaStorage } from '@/modules/media/server/storage'
import { isSiteMediaPublished } from '@/modules/media-library/server/media-admin'

type MediaRouteContext = {
  params: Promise<{ id: string }>
}

export const runtime = 'nodejs'

function notFound() {
  return new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } })
}

export async function GET(request: Request, { params }: MediaRouteContext) {
  await connection()
  try {
    if (!isDatabaseConfigured()) return notFound()
    const { id: candidate } = await params
    const parsed = mediaIdSchema.safeParse(candidate)
    if (!parsed.success) return notFound()

    const requestEtag = request.headers.get('if-none-match')

    const result = await withDatabase(async database => {
      const storage = await createConfiguredMediaStorage(database)
      const asset = await createMediaStore(database, storage).get(parsed.data)
      if (!asset || asset.state !== 'ready') return { status: 'missing' as const }

      const publicAsset = await isSiteMediaPublished(database, asset.id)
      if (!publicAsset && !(await getAdminSession())) {
        return { status: 'missing' as const }
      }

      const etag = `"${asset.sha256}"`
      const cacheHeaders = {
        'Cache-Control': publicAsset ? 'public, max-age=31536000, immutable' : 'private, no-store',
        'Content-Type': asset.mediaType,
        'Content-Disposition': 'inline',
        'ETag': etag,
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
      }
      if (requestEtag === etag) {
        return { status: 'not_modified' as const, headers: cacheHeaders }
      }

      const bytes = await storage.read(asset)
      if (!bytes) return { status: 'missing' as const }
      return { status: 'ok' as const, headers: cacheHeaders, bytes }
    })

    if (result.status === 'missing') return notFound()
    if (result.status === 'not_modified') {
      return new Response(null, { status: 304, headers: result.headers })
    }

    const headers = new Headers(result.headers)
    headers.set('Content-Length', String(result.bytes.byteLength))
    return new Response(result.bytes, { headers })
  } catch (error) {
    unstable_rethrow(error)
    console.error('[media:get] Failed to serve media asset:', error)
    return new Response(null, { status: 500, headers: { 'Cache-Control': 'private, no-store' } })
  }
}
