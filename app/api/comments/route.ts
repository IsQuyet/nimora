import { NextResponse } from 'next/server'
import { connection } from 'next/server'
import { z } from 'zod'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { getAuthSession } from '@/modules/auth/server/auth'
import { createCommentStore } from '@/modules/comments/server/store'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  await connection()
  const postId = new URL(request.url).searchParams.get('postId')
  if (!postId || !z.string().uuid().safeParse(postId).success) {
    return NextResponse.json({ error: 'Invalid postId.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ threads: [] }, { headers: { 'Cache-Control': 'no-store' } })
  }

  const [database, session] = await Promise.all([getSharedDatabase(), getAuthSession()])
  const threads = await createCommentStore(database).listVisibleForPost(postId, {
    userId: session?.blocked ? null : (session?.user.id ?? null),
    isAdmin: Boolean(session?.isAdmin),
  })

  return NextResponse.json({ threads }, { headers: { 'Cache-Control': 'no-store' } })
}
