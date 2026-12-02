import { randomUUID } from 'node:crypto'
import { createAgentUIStreamResponse, createIdGenerator } from 'ai'
import { connection } from 'next/server'
import { unstable_rethrow } from 'next/navigation'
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
  getAgentQuotaPolicy,
  reserveAgentQuotaSlot,
  settleAgentQuotaUsage,
} from '@/modules/agent/server/quota-store'
import {
  PUBLIC_AGENT_MAX_BODY_BYTES,
  readBoundedJsonBody,
  validatePublicAgentRequest,
} from '@/modules/agent/server/request-validation'
import { withAuthUser } from '@/modules/auth/server/user'
import { createPostStore } from '@/modules/posts/server/store'
import { hasAllowedOrigin, jsonError } from '@/lib/server/request-guards'

export const runtime = 'nodejs'
export const maxDuration = 60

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
      const bodyResult = await readBoundedJsonBody(request, PUBLIC_AGENT_MAX_BODY_BYTES)
      if (!bodyResult.ok) {
        return jsonError(bodyResult.error, bodyResult.status)
      }

      const validated = validatePublicAgentRequest(bodyResult.value)
      if (!validated.ok) {
        return jsonError(validated.error, 400)
      }

      const database = await getSharedDatabase()
      const conversationStore = createAgentConversationStore(database)
      const userId = authSession.user.id
      const conversationId = validated.data.conversationId ?? randomUUID()

      // 若复用已有 conversationId，先校验归属权，防止覆盖管理员或其他访客会话
      const existingConversation = await conversationStore.getConversation(conversationId)
      if (existingConversation) {
        const ownedByUser = await conversationStore.getConversation(conversationId, { userId })
        if (!ownedByUser) {
          return jsonError('You do not have access to this conversation.', 403)
        }
      }

      const locale = await getRequestLocale()
      const tAgent = getMessages(locale).agent

      // 优先检查公开对话开关，避免关闭状态仍触发供应商密钥解密
      const policy = await getAgentQuotaPolicy(database)
      if (!policy.publicChatEnabled) {
        return Response.json(
          { error: tAgent.quotaDisabled, reason: 'disabled' },
          { status: 503, headers: { 'Cache-Control': 'no-store' } },
        )
      }

      const resolvedTarget = await resolveConfiguredModelTarget(database, validated.data.model, {
        publicOnly: true,
      })
      if (!resolvedTarget) {
        return jsonError('No public AI model is currently enabled.', 503)
      }

      let contextPostId: string | null = null
      if (validated.data.postId) {
        const published = await createPostStore(database).getPublishedPost(validated.data.postId)
        contextPostId = published?.id ?? null
      }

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
      let completedStepCount = 0
      let accumulatedInputTokens = 0
      let accumulatedOutputTokens = 0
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
          onStepCompleted(step) {
            completedStepCount += 1
            accumulatedInputTokens += step.inputTokens
            accumulatedOutputTokens += step.outputTokens
          },
          onRunCompleted(metrics) {
            runMetrics = metrics
          },
        })

        const originalMessages = validated.data.messages as PublicAgentUIMessage[]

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
          async onEnd({ messages, isAborted, isCancelled }) {
            const finalStepCount = runMetrics?.stepCount ?? completedStepCount
            const finalInputTokens = runMetrics?.inputTokens ?? accumulatedInputTokens
            const finalOutputTokens = runMetrics?.outputTokens ?? accumulatedOutputTokens
            const wasAborted = Boolean(isAborted || isCancelled || request.signal.aborted)
            try {
              await conversationStore.saveMessages({
                conversationId,
                userId,
                postId: contextPostId,
                publishedOnly: true,
                model: modelName,
                messages: messages as Parameters<typeof conversationStore.saveMessages>[0]['messages'],
              })
              if (runMetrics || completedStepCount > 0) {
                await conversationStore.recordRun({
                  conversationId,
                  userId,
                  model: modelName,
                  stepCount: finalStepCount,
                  inputTokens: finalInputTokens,
                  outputTokens: finalOutputTokens,
                  stoppedBy: runMetrics?.stoppedBy ?? (wasAborted ? 'aborted' : 'model'),
                })
              }
            } catch (persistError) {
              console.error('[agent:public] Failed to persist conversation:', persistError)
            } finally {
              await settleOnce({
                inputTokens: finalInputTokens,
                outputTokens: finalOutputTokens,
                // 客户端主动中止或断连绝不退还请求配额，防止流式输出后中途取消白嫖模型
                refundRequest: !wasAborted && finalStepCount === 0,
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
