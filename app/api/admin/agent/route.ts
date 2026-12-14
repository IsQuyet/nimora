import { randomUUID } from 'node:crypto'
import { createAgentUIStreamResponse, createIdGenerator } from 'ai'
import { connection } from 'next/server'
import { unstable_rethrow } from 'next/navigation'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { DEFAULT_AGENT_REASONING, type AdminAgentUIMessage } from '@/modules/agent/model'
import {
  createAdminWritingAgent,
  extractApprovedPatchBaselines,
  type AgentRunMetrics,
} from '@/modules/agent/server/agent'
import { createAgentConversationStore } from '@/modules/agent/server/conversation-store'
import {
  ADMIN_AGENT_MAX_BODY_BYTES,
  readBoundedJsonBody,
  validateAdminAgentRequest,
} from '@/modules/agent/server/request-validation'
import { getAgentWritingMemory } from '@/modules/agent-policy/server/store'
import { withAdmin } from '@/modules/auth/server/admin'
import { deriveScopedSigningKey } from '@/modules/auth/server/secret-crypto'
import {
  resolveConfiguredModelTarget,
  resolveProtocolReasoningProviderOptions,
} from '@/modules/llm/server/runtime'
import { createConfiguredMediaStorage } from '@/modules/media/server/storage'
import { hasAllowedOrigin, jsonError } from '@/lib/server/request-guards'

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

    const authorized = await withAdmin(async () => {
      const bodyResult = await readBoundedJsonBody(request, ADMIN_AGENT_MAX_BODY_BYTES)
      if (!bodyResult.ok) {
        return jsonError(bodyResult.error, bodyResult.status)
      }

      const validated = validateAdminAgentRequest(bodyResult.value)
      if (!validated.ok) {
        return jsonError(validated.error, 400)
      }

      const database = await getSharedDatabase()
      const conversationStore = createAgentConversationStore(database)
      const conversationId = validated.data.conversationId ?? randomUUID()
      const runId = randomUUID()

      // 防止管理员请求误复用或覆盖访客会话（管理员会话 userId 为 null）
      const existingConversation = await conversationStore.getConversation(conversationId)
      if (existingConversation) {
        const ownedByAdmin = await conversationStore.getConversation(conversationId, { userId: null })
        if (!ownedByAdmin) {
          return jsonError('You do not have access to this conversation.', 403)
        }
      }

      const resolvedTarget = await resolveConfiguredModelTarget(database, validated.data.model)
      if (!resolvedTarget) {
        return jsonError(
          'No enabled AI provider or model is configured. Configure one in Settings → System.',
          503,
        )
      }

      const storage = await createConfiguredMediaStorage(database)
      const writingMemory = await getAgentWritingMemory(database)
      const contextPostId = validated.data.postId ?? null
      const liveDraft = validated.data.liveDraft ?? null
      const modelName = resolvedTarget.modelId

      if (!existingConversation) {
        await conversationStore.createConversation({
          id: conversationId,
          userId: null,
          postId: contextPostId,
          model: modelName,
        })
      }

      let runMetrics: AgentRunMetrics | null = null
      let completedStepCount = 0
      let accumulatedInputTokens = 0
      let accumulatedOutputTokens = 0
      let flushChain: Promise<void> = Promise.resolve()
      const locale = await getRequestLocale()

      const approvedPatchBaselines = extractApprovedPatchBaselines(existingConversation?.messages)
      const reasoning = validated.data.reasoning ?? DEFAULT_AGENT_REASONING
      const providerOptions = resolveProtocolReasoningProviderOptions(resolvedTarget.protocol, reasoning)

      const agent = createAdminWritingAgent({
        database,
        storage,
        model: resolvedTarget.languageModel,
        reasoning,
        providerOptions,
        approvalSecret: deriveScopedSigningKey('nimora:agent-approval:v1'),
        conversationId,
        contextPostId,
        liveDraft,
        approvedPatchBaselines,
        writingMemory,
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
              await conversationStore.recordRun({
                runId,
                conversationId,
                userId: null,
                model: modelName,
                stepCount: snapshotSteps,
                inputTokens: snapshotInput,
                outputTokens: snapshotOutput,
                stoppedBy: 'running',
              })
            })
            .catch(err => {
              console.error('[agent:admin] Failed to incrementally persist step usage:', err)
            })
        },
        onRunCompleted(metrics) {
          runMetrics = metrics
        },
      })

      const originalMessages = validated.data.messages as AdminAgentUIMessage[]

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
          await flushChain
          const finalStepCount = runMetrics?.stepCount ?? completedStepCount
          const finalInputTokens = runMetrics?.inputTokens ?? accumulatedInputTokens
          const finalOutputTokens = runMetrics?.outputTokens ?? accumulatedOutputTokens
          try {
            await conversationStore.saveMessages({
              conversationId,
              userId: null,
              postId: contextPostId,
              model: modelName,
              messages: messages as AdminAgentUIMessage[],
            })
            if (runMetrics || completedStepCount > 0) {
              await conversationStore.recordRun({
                runId,
                conversationId,
                userId: null,
                model: modelName,
                stepCount: finalStepCount,
                inputTokens: finalInputTokens,
                outputTokens: finalOutputTokens,
                stoppedBy: runMetrics?.stoppedBy ?? (isAborted || isCancelled ? 'aborted' : 'model'),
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
