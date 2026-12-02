import 'server-only'
import { connection } from 'next/server'
import { z } from 'zod'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { hasAllowedOrigin, jsonError } from '@/lib/server/request-guards'
import { withAdmin } from '@/modules/auth/server/admin'
import { withAuthUser } from '@/modules/auth/server/user'
import { DEFAULT_AGENT_MODEL } from '../model'
import { createAgentConversationStore } from './conversation-store'
import { listEnabledModelOptions } from './provider-store'

type AgentConversationScope = 'admin' | 'public'

const createConversationSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().max(120).optional(),
  postId: z.string().uuid().nullable().optional(),
})

async function runWithScope(
  scope: AgentConversationScope,
  handler: (userId: string | null) => Promise<Response>,
): Promise<Response> {
  if (scope === 'admin') {
    const result = await withAdmin(() => handler(null))
    return result.authorized ? result.value : jsonError('Sign in as admin.', 401)
  }
  const result = await withAuthUser(authSession => handler(authSession.user.id))
  if (!result.authorized) {
    return result.reason === 'blocked'
      ? jsonError('Your account has been restricted from using AI chat.', 403)
      : jsonError('Sign in with GitHub.', 401)
  }
  return result.value
}

export async function handleListConversations(request: Request, scope: AgentConversationScope) {
  await connection()
  return runWithScope(scope, async userId => {
    if (!isDatabaseConfigured()) {
      return jsonError('Database (DATABASE_URL) is not configured.', 503)
    }

    const postIdParam = new URL(request.url).searchParams.get('postId')
    const postIdParsed = postIdParam ? z.string().uuid().safeParse(postIdParam) : null
    if (postIdParsed && !postIdParsed.success) {
      return jsonError('Invalid postId query parameter.', 400)
    }

    const database = await getSharedDatabase()
    const conversations = await createAgentConversationStore(database).listConversations({
      postId: postIdParsed?.data,
      userId,
    })
    return Response.json({ conversations }, { headers: { 'Cache-Control': 'no-store' } })
  })
}

export async function handleCreateConversation(request: Request, scope: AgentConversationScope) {
  await connection()
  if (!hasAllowedOrigin(request)) {
    return jsonError('This agent request origin is not allowed.', 403)
  }

  return runWithScope(scope, async userId => {
    if (!isDatabaseConfigured()) {
      return jsonError('Database (DATABASE_URL) is not configured.', 503)
    }

    let body: unknown = {}
    try {
      const text = await request.text()
      if (text.trim()) body = JSON.parse(text)
    } catch {
      return jsonError('Invalid JSON request body.', 400)
    }
    const parsed = createConversationSchema.safeParse(body)
    if (!parsed.success) {
      return jsonError('Invalid conversation payload.', 400)
    }

    const database = await getSharedDatabase()
    const enabledModels = await listEnabledModelOptions(database, {
      publicOnly: scope === 'public',
    })
    const defaultModel =
      enabledModels.find(item => item.isDefault)?.modelId ?? enabledModels[0]?.modelId ?? DEFAULT_AGENT_MODEL
    const conversation = await createAgentConversationStore(database).createConversation({
      id: parsed.data.id,
      title: parsed.data.title,
      postId: parsed.data.postId ?? null,
      publishedOnly: scope === 'public',
      userId: scope === 'public' ? userId ?? undefined : undefined,
      model: defaultModel,
    })
    return Response.json({ conversation }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
  })
}

export async function handleGetConversation(id: string, scope: AgentConversationScope) {
  await connection()
  return runWithScope(scope, async userId => {
    if (!isDatabaseConfigured()) {
      return jsonError('Database (DATABASE_URL) is not configured.', 503)
    }
    if (!z.string().uuid().safeParse(id).success) {
      return jsonError('Invalid conversation ID.', 400)
    }

    const database = await getSharedDatabase()
    const detail = await createAgentConversationStore(database).getConversation(id, { userId })
    if (!detail) return jsonError('Conversation not found.', 404)
    return Response.json(detail, { headers: { 'Cache-Control': 'no-store' } })
  })
}

export async function handleDeleteConversation(
  request: Request,
  id: string,
  scope: AgentConversationScope,
) {
  await connection()
  if (!hasAllowedOrigin(request)) {
    return jsonError('This agent request origin is not allowed.', 403)
  }

  return runWithScope(scope, async userId => {
    if (!isDatabaseConfigured()) {
      return jsonError('Database (DATABASE_URL) is not configured.', 503)
    }
    if (!z.string().uuid().safeParse(id).success) {
      return jsonError('Invalid conversation ID.', 400)
    }

    const database = await getSharedDatabase()
    const deleted = await createAgentConversationStore(database).deleteConversation(id, { userId })
    if (!deleted) return jsonError('Conversation not found.', 404)
    return Response.json({ deleted: true, id }, { headers: { 'Cache-Control': 'no-store' } })
  })
}
