import { randomUUID } from 'node:crypto'
import { createAgentUIStreamResponse, createIdGenerator } from 'ai'
import { connection } from 'next/server'
import { unstable_rethrow } from 'next/navigation'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { resolveTrustedClientIp } from '@/lib/server/client-ip'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { hasAllowedOrigin, jsonError } from '@/lib/server/request-guards'
import type { PublicAgentUIMessage } from '@/modules/agent/model'
import {
  createPublicSiteAgent,
  type AgentRunMetrics,
} from '@/modules/agent/server/agent'
import { createAgentConversationStore } from '@/modules/agent/server/conversation-store'
import {
  PUBLIC_AGENT_MAX_BODY_BYTES,
  readBoundedJsonBody,
  validatePublicAgentRequest,
} from '@/modules/agent/server/request-validation'
import {
  checkAndRecordPublicRequest,
  getAgentPublicPolicy,
  recordIncrementalPublicTokens,
} from '@/modules/agent-policy/server/store'
import { getAuthSession } from '@/modules/auth/server/auth'
import { isIpBlocked } from '@/modules/auth/server/ip-controls'
import { resolveConfiguredModelTarget } from '@/modules/llm/server/runtime'
import { createPostStore } from '@/modules/posts/server/store'

export const runtime = 'nodejs'
export const maxDuration = 300

export async function POST(request: Request) {
  await connection()
  try {
    if (!hasAllowedOrigin(request)) {
      return jsonError('This agent request origin is not allowed.', 403)
    }
    if (!isDatabaseConfigured()) {
      return jsonError('Database (DATABASE_URL) is not configured.', 503)
    }

    const database = await getSharedDatabase()
    const clientIp = resolveTrustedClientIp(request)

    if (await isIpBlocked(database, clientIp)) {
      return Response.json(
        { error: '当前来源已被站点限制访问公开 AI 助手。', reason: 'blocked_ip' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    // 若恰好已登录 GitHub 且被管理员封禁，同样直接拦截（不消耗全站预算）
    const session = await getAuthSession()
    if (session?.blocked) {
      return jsonError('Your account has been restricted from using AI chat.', 403)
    }

    // 未开启或已跳闸时立即返回 503，避免无意义的请求体解析与上游查询
    const currentPolicy = await getAgentPublicPolicy(database)
    if (!currentPolicy.publicChatEnabled) {
      return Response.json(
        {
          error: currentPolicy.trippedAt
            ? '站点公开 AI 今日已触发安全预算熔断保护，暂已停止服务。'
            : '站点暂未开启公开 AI 对话。',
          reason: currentPolicy.trippedAt ? 'circuit_tripped' : 'disabled',
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const bodyResult = await readBoundedJsonBody(request, PUBLIC_AGENT_MAX_BODY_BYTES)
    if (!bodyResult.ok) {
      return jsonError(bodyResult.error, bodyResult.status)
    }

    const validated = validatePublicAgentRequest(bodyResult.value)
    if (!validated.ok) {
      return jsonError(validated.error, 400)
    }

    const userId = session?.user.id ?? null
    const conversationStore = createAgentConversationStore(database)
    const conversationId = validated.data.conversationId ?? randomUUID()
    const runId = randomUUID()
    let existingConversation = null

    if (userId) {
      existingConversation = await conversationStore.getConversation(conversationId)
      if (existingConversation) {
        const ownedByUser = await conversationStore.getConversation(conversationId, { userId })
        if (!ownedByUser) {
          return jsonError('You do not have access to this conversation.', 403)
        }
      }
    }

    const resolvedTarget = await resolveConfiguredModelTarget(database, validated.data.model, {
      publicOnly: true,
    })
    if (!resolvedTarget) {
      return jsonError('No public AI model is currently enabled.', 503)
    }

    // 校验通过即将触发模型调用时再原子扣减全站与来源 IP 计数并校验保险丝
    const check = await checkAndRecordPublicRequest(database, clientIp)
    if (!check.ok) {
      return Response.json(
        { error: check.message, reason: check.reason },
        { status: check.status, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    let contextPostId: string | null = null
    if (validated.data.postId) {
      const published = await createPostStore(database).getPublishedPost(validated.data.postId)
      contextPostId = published?.id ?? null
    }

    const locale = await getRequestLocale()
    const modelName = resolvedTarget.modelId
    const usageDate = check.usageDate

    if (userId && !existingConversation) {
      await conversationStore.createConversation({
        id: conversationId,
        userId,
        postId: contextPostId,
        publishedOnly: true,
        model: modelName,
      })
    }

    let runMetrics: AgentRunMetrics | null = null
    let completedStepCount = 0
    let accumulatedInputTokens = 0
    let accumulatedOutputTokens = 0
    let recordedTokens = 0
    let flushChain: Promise<void> = Promise.resolve()
    const runAbortController = new AbortController()
    const forwardAbort = () => runAbortController.abort()
    if (request.signal.aborted) {
      runAbortController.abort()
    } else {
      request.signal.addEventListener('abort', forwardAbort, { once: true })
    }

    const agent = createPublicSiteAgent({
      database,
      model: resolvedTarget.languageModel,
      providerOptions: resolvedTarget.providerOptions,
      maxSteps: check.policy.maxStepsPerRun,
      contextPostId,
      locale,
      onStepCompleted(step) {
        completedStepCount += 1
        accumulatedInputTokens += step.inputTokens
        accumulatedOutputTokens += step.outputTokens
        const snapshotSteps = completedStepCount
        const snapshotInput = accumulatedInputTokens
        const snapshotOutput = accumulatedOutputTokens
        flushChain = flushChain
          .then(async () => {
            const { addedTokens, tripped } = await recordIncrementalPublicTokens(database, {
              usageDate,
              clientIp,
              inputTokens: step.inputTokens,
              outputTokens: step.outputTokens,
            })
            recordedTokens += addedTokens
            if (tripped) {
              // 断路器中途跳闸后立刻中止当前多步执行，防止继续消耗后续步骤预算
              runAbortController.abort()
            }
            if (userId) {
              await conversationStore.recordRun({
                runId,
                conversationId,
                userId,
                model: modelName,
                stepCount: snapshotSteps,
                inputTokens: snapshotInput,
                outputTokens: snapshotOutput,
                stoppedBy: tripped ? 'circuit_tripped' : 'running',
              })
            }
          })
          .catch(err => {
            console.error('[agent:public] Failed to incrementally record step usage:', err)
          })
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
      abortSignal: runAbortController.signal,
      headers: {
        'X-Agent-Conversation-Id': conversationId,
        'Cache-Control': 'no-store',
      },
      async onEnd({ messages, isAborted, isCancelled }) {
        request.signal.removeEventListener('abort', forwardAbort)
        await flushChain
        const finalStepCount = runMetrics?.stepCount ?? completedStepCount
        const finalInputTokens = runMetrics?.inputTokens ?? accumulatedInputTokens
        const finalOutputTokens = runMetrics?.outputTokens ?? accumulatedOutputTokens
        const totalTokens = finalInputTokens + finalOutputTokens
        const remainingDelta = Math.max(0, totalTokens - recordedTokens)
        const wasAborted = Boolean(isAborted || isCancelled || request.signal.aborted)

        try {
          if (remainingDelta > 0) {
            await recordIncrementalPublicTokens(database, {
              usageDate,
              clientIp,
              inputTokens: remainingDelta,
              outputTokens: 0,
            })
          }
          if (userId) {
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
                runId,
                conversationId,
                userId,
                model: modelName,
                stepCount: finalStepCount,
                inputTokens: finalInputTokens,
                outputTokens: finalOutputTokens,
                stoppedBy: runMetrics?.stoppedBy ?? (wasAborted ? 'aborted' : 'model'),
              })
            }
          }
        } catch (persistError) {
          console.error('[agent:public] Failed to persist public run:', persistError)
        }
      },
    })
  } catch (error) {
    unstable_rethrow(error)
    console.error('[agent:public] Request failed:', error)
    return jsonError('Could not complete the agent request.', 500)
  }
}
