import { connection } from 'next/server'
import { z } from 'zod'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { createAgentConversationStore } from '@/modules/agent/server/conversation-store'
import { withAuthUser } from '@/modules/auth/server/user'
import { hasAllowedAgentOrigin, jsonAgentError } from '../../../admin/agent/guards'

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

  const result = await withAuthUser(async authSession => {
    const database = await getSharedDatabase()
    const detail = await createAgentConversationStore(database).getConversation(id, {
      userId: authSession.user.id,
    })
    if (!detail) return jsonAgentError('Conversation not found.', 404)
    return Response.json(detail, { headers: { 'Cache-Control': 'no-store' } })
  })

  if (!result.authorized) {
    return result.reason === 'blocked'
      ? jsonAgentError('Your account has been restricted from using AI chat.', 403)
      : jsonAgentError('Sign in with GitHub.', 401)
  }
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

  const result = await withAuthUser(async authSession => {
    const database = await getSharedDatabase()
    const deleted = await createAgentConversationStore(database).deleteConversation(id, {
      userId: authSession.user.id,
    })
    if (!deleted) return jsonAgentError('Conversation not found.', 404)
    return Response.json({ deleted: true, id }, { headers: { 'Cache-Control': 'no-store' } })
  })

  if (!result.authorized) {
    return result.reason === 'blocked'
      ? jsonAgentError('Your account has been restricted from using AI chat.', 403)
      : jsonAgentError('Sign in with GitHub.', 401)
  }
  return result.value
}
