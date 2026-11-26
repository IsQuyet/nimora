import 'server-only'
import { createHmac } from 'node:crypto'
import { createOpenAI } from '@ai-sdk/openai'
import { isStepCount, pruneMessages, ToolLoopAgent, type LanguageModel } from 'ai'
import { redirect } from 'next/navigation'
import { routes } from '@/lib/routes'
import { getSharedDatabase, type AppDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { withAdmin } from '@/modules/auth/server/admin'
import { getAuthSecret } from '@/modules/auth/server/secret'
import type { MediaStorage } from '@/modules/media/server/storage'
import {
  ADMIN_AGENT_MAX_STEPS,
  AGENT_PRUNE_AFTER_MESSAGES,
  DEFAULT_AGENT_MODEL,
} from '../model'
import { createAgentConversationStore } from './conversation-store'
import { createAdminAgentTools } from './tools'

export type AgentRunMetrics = {
  stepCount: number
  inputTokens: number
  outputTokens: number
  stoppedBy: string
}

function buildAdminWritingInstructions(contextPostId?: string | null): string {
  const lines = [
    '你是 Nimora 个人网站（博客、画廊与项目展示平台）的作者写作助手，目前正在管理员后台协助作者工作。',
    '工作守则：',
    '1. 所有站内事实（文章标题、UUID、草稿状态、媒体 ID、项目经历）必须通过工具实时查询，严禁凭空编造。',
    '2. 当作者需要推荐或插入配图时，必须先调用 list_media_assets 或 list_published_gallery，并直接使用工具返回的 Markdown 图片语法（如 ![alt](/media/<id>)）。',
    '3. 你可以使用 save_post_draft 工具创建新草稿或更新现有草稿（绝不会直接公开发布）；更新已有草稿前必须先调用 read_post_draft 拿到当前 revisionId，并在 save_post_draft 中一并传入。',
    '4. 每次调用 save_post_draft 都会触发人工审批；如果作者拒绝了保存请求，请尊重决定并不要在未得到新指示前重复提交同一修改。',
    '5. 回答尽量结构化、克制精炼，默认使用中文（保留专业英文术语）。',
  ]
  if (contextPostId) {
    lines.push(
      `当前编辑器上下文：作者正在编辑器里打开文章 ${contextPostId}。涉及“当前文章/这篇文章/帮我改写”等请求时，请优先针对文章 ${contextPostId} 调用 read_post_draft 获取最新内容后再分析或提交改动。`,
    )
  }
  return lines.join('\n')
}

export function isAgentConfigured(environment: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(environment.OPENAI_API_KEY?.trim())
}

export function resolveAgentModelName(environment: NodeJS.ProcessEnv = process.env): string {
  return environment.OPENAI_MODEL?.trim() || DEFAULT_AGENT_MODEL
}

export function resolveToolApprovalSecret(environment: NodeJS.ProcessEnv = process.env): string | undefined {
  const dedicated = environment.TOOL_APPROVAL_SECRET?.trim()
  if (dedicated) return dedicated
  const authSecret = getAuthSecret()
  if (!authSecret) return undefined
  return createHmac('sha256', authSecret).update('nimora:agent-approval:v1').digest('base64url')
}

export function getAgentRuntimeStatus() {
  return {
    configured: isAgentConfigured(),
    model: resolveAgentModelName(),
    databaseConfigured: isDatabaseConfigured(),
  }
}

export async function getAdminAgentPageState(options: { postId?: string | null } = {}) {
  const result = await withAdmin(async () => {
    const runtime = getAgentRuntimeStatus()
    if (!runtime.databaseConfigured) {
      return {
        ...runtime,
        conversations: [],
        activeDetail: null,
      }
    }

    const database = await getSharedDatabase()
    const store = createAgentConversationStore(database)
    const conversations = await store.listConversations({ postId: options.postId })
    const activeDetail = conversations.length > 0 ? await store.getConversation(conversations[0].id) : null
    return {
      ...runtime,
      conversations,
      activeDetail,
    }
  })
  if (!result.authorized) redirect(routes.admin.login)
  return result.value
}

export function resolveAgentLanguageModel(environment: NodeJS.ProcessEnv = process.env): LanguageModel {
  const apiKey = environment.OPENAI_API_KEY?.trim()
  if (!apiKey) {
    throw new Error('缺少 OPENAI_API_KEY，请在 .env.local 配置后重试。')
  }
  const baseURL = environment.OPENAI_BASE_URL?.trim() || undefined
  const provider = createOpenAI({ apiKey, baseURL })
  return provider(resolveAgentModelName(environment))
}

/** 创建管理员写作助手 Agent（带步数熔断、上下文裁剪、写草稿人工审批及轨迹回调）。 */
export function createAdminWritingAgent({
  database,
  storage,
  model,
  approvalSecret = resolveToolApprovalSecret(),
  contextPostId = null,
  onRunCompleted,
}: {
  database: AppDatabase
  storage: MediaStorage
  model?: LanguageModel
  approvalSecret?: string
  contextPostId?: string | null
  onRunCompleted?: (metrics: AgentRunMetrics) => Promise<void> | void
}) {
  return new ToolLoopAgent({
    model: model ?? resolveAgentLanguageModel(),
    instructions: buildAdminWritingInstructions(contextPostId),
    tools: createAdminAgentTools({ database, storage }),
    toolApproval: {
      save_post_draft: ({ postId, title }) => ({
        type: 'user-approval',
        reason: postId
          ? `准备将草稿修改保存到文章「${title}」（会追加一条可回滚修订）`
          : `准备创建新草稿「${title}」（仅保存为草稿，不会公开发布）`,
      }),
    },
    experimental_toolApprovalSecret: approvalSecret,
    stopWhen: isStepCount(ADMIN_AGENT_MAX_STEPS),
    prepareStep: async ({ messages }) => {
      if (messages.length <= AGENT_PRUNE_AFTER_MESSAGES) return {}
      return {
        messages: pruneMessages({
          messages,
          reasoning: 'before-last-message',
          toolCalls: 'before-last-2-messages',
          emptyMessages: 'remove',
        }),
      }
    },
    onToolExecutionEnd({ toolCall, toolExecutionMs, toolOutput }) {
      console.info(
        `[agent:tool] ${toolCall.toolName} (${toolExecutionMs}ms) -> ${toolOutput.type}`,
      )
    },
    onStepEnd({ stepNumber, finishReason, usage }) {
      console.info(
        `[agent:step] #${stepNumber} finish=${finishReason} input=${usage.inputTokens ?? 0} output=${usage.outputTokens ?? 0}`,
      )
    },
    async onEnd({ steps, usage, stoppedBy }) {
      if (!onRunCompleted) return
      await onRunCompleted({
        stepCount: steps.length,
        inputTokens: usage.inputTokens ?? 0,
        outputTokens: usage.outputTokens ?? 0,
        stoppedBy: stoppedBy ?? 'model',
      })
    },
  })
}
