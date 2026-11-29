import { connection } from 'next/server'
import { z } from 'zod'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { DEFAULT_AGENT_MODEL } from '@/modules/agent/model'
import { createAgentConversationStore } from '@/modules/agent/server/conversation-store'
import { listEnabledModelOptions } from '@/modules/agent/server/provider-store'
import { withAdmin } from '@/modules/auth/server/admin'
import { hasAllowedAgentOrigin, jsonAgentError } from '../guards'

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

  const result = await withAdmin(async () => {
    const database = await getSharedDatabase()
    const conversations = await createAgentConversationStore(database).listConversations({
      postId: postIdParsed?.data,
      userId: null,
    })
    return Response.json({ conversations }, { headers: { 'Cache-Control': 'no-store' } })
  })

  if (!result.authorized) return jsonAgentError('Sign in as admin.', 401)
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

  const result = await withAdmin(async () => {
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
    const enabledModels = await listEnabledModelOptions(database)
    const defaultModel = enabledModels.find(item => item.isDefault)?.modelId ?? enabledModels[0]?.modelId ?? DEFAULT_AGENT_MODEL
    const conversation = await createAgentConversationStore(database).createConversation({
      id: parsed.data.id,
      title: parsed.data.title,
      postId: parsed.data.postId ?? null,
      model: defaultModel,
    })
    return Response.json({ conversation }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
  })

  if (!result.authorized) return jsonAgentError('Sign in as admin.', 401)
  return result.value
}
