import { createAgentUIStreamResponse } from 'ai'
import { connection } from 'next/server'
import { unstable_rethrow } from 'next/navigation'
import { z } from 'zod'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { getSiteUrl } from '@/lib/server/site-config'
import { createAdminWritingAgent, isAgentConfigured } from '@/modules/agent/server/agent'
import { withAdmin } from '@/modules/auth/server/admin'
import { createConfiguredMediaStorage } from '@/modules/media/server/storage'

export const runtime = 'nodejs'
export const maxDuration = 60

const agentChatRequestSchema = z.object({
  messages: z.array(z.unknown()).min(1),
})

function jsonError(message: string, status: number) {
  return Response.json(
    { error: message },
    { status, headers: { 'Cache-Control': 'no-store' } },
  )
}

function hasAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return false
  try {
    return new URL(origin).origin === getSiteUrl().origin
  } catch {
    return false
  }
}

export async function POST(request: Request) {
  await connection()
  try {
    if (!hasAllowedOrigin(request)) {
      return jsonError('This agent request origin is not allowed.', 403)
    }
    if (!isDatabaseConfigured()) {
      return jsonError('Database (DATABASE_URL) is not configured.', 503)
    }
    if (!isAgentConfigured()) {
      return jsonError('Agent model API key (OPENAI_API_KEY) is not configured.', 503)
    }

    const authorized = await withAdmin(async () => {
      let body: unknown
      try {
        body = await request.json()
      } catch {
        return jsonError('Invalid JSON request body.', 400)
      }

      const parsed = agentChatRequestSchema.safeParse(body)
      if (!parsed.success) {
        return jsonError('Messages array must contain at least one message.', 400)
      }

      const database = await getSharedDatabase()
      const storage = createConfiguredMediaStorage()
      const agent = createAdminWritingAgent({ database, storage })

      return createAgentUIStreamResponse({
        agent,
        uiMessages: parsed.data.messages,
        abortSignal: request.signal,
      })
    })

    if (!authorized.authorized) {
      return jsonError('Sign in as admin to use the writing assistant.', 401)
    }
    return authorized.value
  } catch (error) {
    unstable_rethrow(error)
    console.error('管理员 Agent 响应失败。', error)
    return jsonError('Could not complete the agent request.', 500)
  }
}
