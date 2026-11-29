import { connection } from 'next/server'
import { z } from 'zod'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { createAgentConversationStore } from '@/modules/agent/server/conversation-store'
import { withAdmin } from '@/modules/auth/server/admin'
import { hasAllowedAgentOrigin, jsonAgentError } from '../../guards'

export const runtime = 'nodejs'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function GET(_request: Request, { params }: RouteContext) {
  await connection()
  if (!isDatabaseConfigured()) {
    return jsonAgentError('Database (DATABASE_URL) is not configured.', 503)
  }
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) {
    return jsonAgentError('Invalid conversation ID.', 400)
  }

  const result = await withAdmin(async () => {
    const database = await getSharedDatabase()
    const detail = await createAgentConversationStore(database).getConversation(id, { userId: null })
    if (!detail) return jsonAgentError('Conversation not found.', 404)
    return Response.json(detail, { headers: { 'Cache-Control': 'no-store' } })
  })

  if (!result.authorized) return jsonAgentError('Sign in as admin.', 401)
  return result.value
}

export async function DELETE(request: Request, { params }: RouteContext) {
  await connection()
  if (!hasAllowedAgentOrigin(request)) {
    return jsonAgentError('This agent request origin is not allowed.', 403)
  }
  if (!isDatabaseConfigured()) {
    return jsonAgentError('Database (DATABASE_URL) is not configured.', 503)
  }
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) {
    return jsonAgentError('Invalid conversation ID.', 400)
  }

  const result = await withAdmin(async () => {
    const database = await getSharedDatabase()
    const deleted = await createAgentConversationStore(database).deleteConversation(id, { userId: null })
    if (!deleted) return jsonAgentError('Conversation not found.', 404)
    return Response.json({ deleted: true, id }, { headers: { 'Cache-Control': 'no-store' } })
  })

  if (!result.authorized) return jsonAgentError('Sign in as admin.', 401)
  return result.value
}
