import { connection } from 'next/server'
import { unstable_rethrow } from 'next/navigation'
import { withDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { DEFAULT_PALETTE_LIMIT } from '@/modules/search/model'
import { searchSiteDatabase } from '@/modules/search/server/public'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  await connection()
  try {
    if (!isDatabaseConfigured()) {
      return Response.json({ error: 'Database is not configured.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
    }
    const { searchParams } = new URL(request.url)
    const result = await withDatabase(database =>
      searchSiteDatabase(database, {
        q: searchParams.get('q') ?? '',
        scope: searchParams.get('scope') ?? searchParams.get('type') ?? 'all',
        limit: searchParams.get('limit') ?? DEFAULT_PALETTE_LIMIT,
      }),
    )

    return Response.json(result, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    unstable_rethrow(error)
    console.error('[search] Request failed:', error)
    return Response.json(
      { error: 'Search is temporarily unavailable.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
