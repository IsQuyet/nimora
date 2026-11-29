import { connection } from 'next/server'
import { z } from 'zod'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { DEFAULT_AGENT_MODEL } from '@/modules/agent/model'
import { createAgentConversationStore } from '@/modules/agent/server/conversation-store'
import { listEnabledModelOptions } from '@/modules/agent/server/provider-store'
import { withAuthUser } from '@/modules/auth/server/user'
import { hasAllowedAgentOrigin, jsonAgentError } from '../../admin/agent/guards'

export const runtime = 'nodejs'

const createConversationSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().max(120).optional(),
  postId: z.string().uuid().nullable().optional(),
})

export async function GET(request: Request) {
  await connection()
  if (!isDatabaseConfigured()) {
    return jsonAgentError('Database (DATABASE_URL) is not configured.', 503)
  }

  const postIdParam = new URL(request.url).searchParams.get('postId')
  const postIdParsed = postIdParam ? z.string().uuid().safeParse(postIdParam) : null
  if (postIdParsed && !postIdParsed.success) {
    return jsonAgentError('Invalid postId query parameter.', 400)
  }

  const result = await withAuthUser(async authSession => {
    const database = await getSharedDatabase()
    const conversations = await createAgentConversationStore(database).listConversations({
      postId: postIdParsed?.data,
      userId: authSession.user.id,
    })
    return Response.json({ conversations }, { headers: { 'Cache-Control': 'no-store' } })
  })

  if (!result.authorized) {
    return result.reason === 'blocked'
      ? jsonAgentError('Your account has been restricted from using AI chat.', 403)
      : jsonAgentError('Sign in with GitHub.', 401)
  }
  return result.value
}

export async function POST(request: Request) {
  await connection()
  if (!hasAllowedAgentOrigin(request)) {
    return jsonAgentError('This agent request origin is not allowed.', 403)
  }
  if (!isDatabaseConfigured()) {
    return jsonAgentError('Database (DATABASE_URL) is not configured.', 503)
  }

  const result = await withAuthUser(async authSession => {
    let body: unknown = {}
    try {
      const text = await request.text()
      if (text.trim()) body = JSON.parse(text)
    } catch {
      return jsonAgentError('Invalid JSON request body.', 400)
    }
    const parsed = createConversationSchema.safeParse(body)
    if (!parsed.success) {
      return jsonAgentError('Invalid conversation payload.', 400)
    }

    const database = await getSharedDatabase()
    const enabledModels = await listEnabledModelOptions(database, { publicOnly: true })
    const defaultModel = enabledModels.find(item => item.isDefault)?.modelId ?? enabledModels[0]?.modelId ?? DEFAULT_AGENT_MODEL
    const conversation = await createAgentConversationStore(database).createConversation({
      id: parsed.data.id,
      title: parsed.data.title,
      postId: parsed.data.postId ?? null,
      userId: authSession.user.id,
      model: defaultModel,
    })
    return Response.json({ conversation }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
  })

  if (!result.authorized) {
    return result.reason === 'blocked'
      ? jsonAgentError('Your account has been restricted from using AI chat.', 403)
      : jsonAgentError('Sign in with GitHub.', 401)
  }
  return result.value
}
