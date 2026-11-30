import { randomUUID } from 'node:crypto'
import { createAgentUIStreamResponse, createIdGenerator } from 'ai'
import { connection } from 'next/server'
import { unstable_rethrow } from 'next/navigation'
import { z } from 'zod'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import type { PublicAgentUIMessage } from '@/modules/agent/model'
import {
  createPublicSiteAgent,
  type AgentRunMetrics,
} from '@/modules/agent/server/agent'
import { createAgentConversationStore } from '@/modules/agent/server/conversation-store'
import { resolveConfiguredModelTarget } from '@/modules/agent/server/provider-store'
import {
  reserveAgentQuotaSlot,
  settleAgentQuotaUsage,
} from '@/modules/agent/server/quota-store'
import { withAuthUser } from '@/modules/auth/server/user'
import { createPostStore } from '@/modules/posts/server/store'
import { hasAllowedOrigin, jsonError } from '@/lib/server/request-guards'

export const runtime = 'nodejs'
export const maxDuration = 60

const publicAgentChatRequestSchema = z.object({
  conversationId: z.string().uuid().optional(),
  postId: z.string().uuid().nullable().optional(),
  model: z.string().trim().min(1).max(160).optional(),
  messages: z.array(z.unknown()).min(1).max(60),
})

function hasFileAttachmentPart(messages: unknown[]): boolean {
  return messages.some(message => {
    if (!message || typeof message !== 'object') return false
    const parts = (message as { parts?: unknown }).parts
    if (!Array.isArray(parts)) return false
    return parts.some(part => Boolean(part && typeof part === 'object' && (part as { type?: unknown }).type === 'file'))
  })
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

    const authorized = await withAuthUser(async authSession => {
      let body: unknown
      try {
        body = await request.json()
      } catch {
        return jsonError('Invalid JSON request body.', 400)
      }

      const parsed = publicAgentChatRequestSchema.safeParse(body)
      if (!parsed.success) {
        return jsonError('Messages array must contain between 1 and 60 messages.', 400)
      }
      if (hasFileAttachmentPart(parsed.data.messages)) {
        return jsonError('File attachments are not enabled in public chat.', 400)
      }

      const database = await getSharedDatabase()
      const conversationStore = createAgentConversationStore(database)
      const userId = authSession.user.id
      const conversationId = parsed.data.conversationId ?? randomUUID()

      // 若复用已有 conversationId，先校验归属权，防止覆盖管理员或其他访客会话
      const existingConversation = await conversationStore.getConversation(conversationId)
      if (existingConversation) {
        const ownedByUser = await conversationStore.getConversation(conversationId, { userId })
        if (!ownedByUser) {
          return jsonError('You do not have access to this conversation.', 403)
        }
      }

      const resolvedTarget = await resolveConfiguredModelTarget(database, parsed.data.model, {
        publicOnly: true,
      })
      if (!resolvedTarget) {
        return jsonError('No public AI model is currently enabled.', 503)
      }

      let contextPostId: string | null = null
      if (parsed.data.postId) {
        const published = await createPostStore(database).getPublishedPost(parsed.data.postId)
        contextPostId = published?.id ?? null
      }

      const locale = await getRequestLocale()
      const tAgent = getMessages(locale).agent
      const reservation = await reserveAgentQuotaSlot(database, userId)
      if (!reservation.ok) {
        const localizedMessage =
          reservation.reason === 'blocked'
            ? tAgent.quotaBlocked
            : reservation.reason === 'disabled'
              ? tAgent.quotaDisabled
              : reservation.reason === 'in_flight'
                ? tAgent.quotaInFlight
                : reservation.reason === 'cooldown'
                  ? tAgent.quotaCooldown(reservation.retryAfterSeconds ?? 1)
                  : reservation.message
        return Response.json(
          { error: localizedMessage, reason: reservation.reason },
          {
            status: reservation.status,
            headers: {
              'Cache-Control': 'no-store',
              ...(reservation.retryAfterSeconds
                ? { 'Retry-After': String(reservation.retryAfterSeconds) }
                : {}),
            },
          },
        )
      }

      const modelName = resolvedTarget.modelId
      let runMetrics: AgentRunMetrics | null = null
      let settled = false

      async function settleOnce(options: {
        inputTokens?: number
        outputTokens?: number
        refundRequest?: boolean
      }) {
        if (settled) return
        settled = true
        try {
          await settleAgentQuotaUsage(database, {
            userId,
            usageDate: reservation.ok ? reservation.usageDate : '',
            ...options,
          })
        } catch (settleError) {
          console.error('[agent:public] Failed to settle public quota:', settleError)
        }
      }

      try {
        const agent = createPublicSiteAgent({
          database,
          model: resolvedTarget.languageModel,
          providerOptions: resolvedTarget.providerOptions,
          maxSteps: reservation.policy.maxStepsPerRun,
          contextPostId,
          locale,
          onRunCompleted(metrics) {
            runMetrics = metrics
          },
        })

        const originalMessages = parsed.data.messages as PublicAgentUIMessage[]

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
                userId,
                postId: contextPostId,
                model: modelName,
                messages: messages as Parameters<typeof conversationStore.saveMessages>[0]['messages'],
              })
              if (runMetrics) {
                await conversationStore.recordRun({
                  conversationId,
                  userId,
                  model: modelName,
                  ...runMetrics,
                })
              }
            } catch (persistError) {
              console.error('[agent:public] Failed to persist conversation:', persistError)
            } finally {
              await settleOnce({
                inputTokens: runMetrics?.inputTokens ?? 0,
                outputTokens: runMetrics?.outputTokens ?? 0,
                refundRequest: !runMetrics || runMetrics.stepCount === 0,
              })
            }
          },
        })
      } catch (streamInitError) {
        await settleOnce({ refundRequest: true })
        throw streamInitError
      }
    })

    if (!authorized.authorized) {
      return authorized.reason === 'blocked'
        ? jsonError('Your account has been restricted from using AI chat.', 403)
        : jsonError('Sign in with GitHub to use the site assistant.', 401)
    }

    return authorized.value
  } catch (error) {
    unstable_rethrow(error)
    console.error('[agent:public] Request failed:', error)
    return jsonError('Could not complete the agent request.', 500)
  }
}
