import { randomUUID } from 'node:crypto'
import { createAgentUIStreamResponse, createIdGenerator } from 'ai'
import { connection } from 'next/server'
import { unstable_rethrow } from 'next/navigation'
import { z } from 'zod'
import { getRequestLocale } from '@/lib/i18n/server'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import type { AdminAgentUIMessage } from '@/modules/agent/model'
import {
  createAdminWritingAgent,
  type AgentRunMetrics,
} from '@/modules/agent/server/agent'
import { createAgentConversationStore } from '@/modules/agent/server/conversation-store'
import { resolveConfiguredModelTarget } from '@/modules/agent/server/provider-store'
import { withAdmin } from '@/modules/auth/server/admin'
import { createConfiguredMediaStorage } from '@/modules/media/server/storage'
import { hasAllowedOrigin, jsonError } from '@/lib/server/request-guards'

export const runtime = 'nodejs'
export const maxDuration = 60

const agentChatRequestSchema = z.object({
  conversationId: z.string().uuid().optional(),
  postId: z.string().uuid().nullable().optional(),
  model: z.string().trim().min(1).max(160).optional(),
  messages: z.array(z.unknown()).min(1),
})

export async function POST(request: Request) {
  await connection()
  try {
    if (!hasAllowedOrigin(request)) {
      return jsonError('This agent request origin is not allowed.', 403)
    }
    if (!isDatabaseConfigured()) {
      return jsonError('Database (DATABASE_URL) is not configured.', 503)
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
      const resolvedTarget = await resolveConfiguredModelTarget(database, parsed.data.model)
      if (!resolvedTarget) {
        return jsonError(
          'No enabled AI provider or model is configured. Configure one in Settings → Agent.',
          503,
        )
      }

      const storage = await createConfiguredMediaStorage(database)
      const conversationStore = createAgentConversationStore(database)
      const conversationId = parsed.data.conversationId ?? randomUUID()
      const contextPostId = parsed.data.postId ?? null
      const modelName = resolvedTarget.modelId

      let runMetrics: AgentRunMetrics | null = null
      const locale = await getRequestLocale()
      const agent = createAdminWritingAgent({
        database,
        storage,
        model: resolvedTarget.languageModel,
        providerOptions: resolvedTarget.providerOptions,
        contextPostId,
        locale,
        onRunCompleted(metrics) {
          runMetrics = metrics
        },
      })

      const originalMessages = parsed.data.messages as AdminAgentUIMessage[]

      return createAgentUIStreamResponse({
        agent,
        uiMessages: originalMessages,
        originalMessages,
        generateMessageId: createIdGenerator({ prefix: 'msg', size: 16 }),
        abortSignal: request.signal,
        headers: {
          'X-Agent-Conversation-Id': conversationId,
          'Cache-Control': 'no-store',
        },
        async onEnd({ messages }) {
          try {
            await conversationStore.saveMessages({
              conversationId,
              postId: contextPostId,
              model: modelName,
              messages: messages as AdminAgentUIMessage[],
            })
            if (runMetrics) {
              await conversationStore.recordRun({
                conversationId,
                model: modelName,
                ...runMetrics,
              })
            }
          } catch (persistError) {
            console.error('[agent:admin] Failed to persist conversation:', persistError)
          }
        },
      })
    })

    if (!authorized.authorized) {
      return jsonError('Sign in as admin to use the writing assistant.', 401)
    }
    return authorized.value
  } catch (error) {
    unstable_rethrow(error)
    console.error('[agent:admin] Request failed:', error)
    return jsonError('Could not complete the agent request.', 500)
  }
}
