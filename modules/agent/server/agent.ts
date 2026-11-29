import 'server-only'
import { createHmac } from 'node:crypto'
import { isStepCount, pruneMessages, ToolLoopAgent, type LanguageModel } from 'ai'
import { redirect } from 'next/navigation'
import type { Locale } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { getSharedDatabase, type AppDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { withAdmin } from '@/modules/auth/server/admin'
import type { ManagedUserSummary } from '@/modules/auth/model'
import { getAuthSecret } from '@/modules/auth/server/secret'
import { createUserControlStore } from '@/modules/auth/server/users'
import type { MediaStorage } from '@/modules/media/server/storage'
import {
  AGENT_MAX_STEPS_GUARD,
  AGENT_PRUNE_AFTER_MESSAGES,
  DEFAULT_AGENT_PROTOCOL,
  type AgentModelOption,
  type AgentProtocol,
  type AgentQuotaPolicy,
} from '../model'
import {
  getAgentSettingsData,
  listEnabledModelOptions,
  type OpenAIProviderStepOptions,
} from './provider-store'
import { DEFAULT_AGENT_QUOTA_POLICY, getAgentQuotaPolicy } from './quota-store'
import { createAdminAgentTools, createPublicAgentTools } from './tools'

export type AgentRunMetrics = {
  stepCount: number
  inputTokens: number
  outputTokens: number
  stoppedBy: string
}

export type AgentRuntimeStatus = {
  configured: boolean
  databaseConfigured: boolean
  protocol: AgentProtocol
  model: string
  models: AgentModelOption[]
  publicConfigured: boolean
  publicModel: string
  publicModels: AgentModelOption[]
  quotaPolicy: AgentQuotaPolicy
}

function buildAdminWritingInstructions(contextPostId?: string | null, locale: Locale = 'zh'): string {
  const lines = [
    '你是 Nimora 个人网站（博客、画廊与项目展示平台）的作者写作助手，目前正在管理员后台协助作者工作。',
    '工作守则：',
    '1. 所有站内事实（文章标题、UUID、草稿状态、媒体 ID、项目经历）必须通过工具实时查询，严禁凭空编造。',
    '2. 当作者需要推荐或插入配图时，必须先调用 list_media_assets 或 list_published_gallery，并直接使用工具返回的 Markdown 图片语法（如 ![alt](/media/<id>)）。',
    '3. 你可以使用 save_post_draft 工具创建新草稿或更新现有草稿（绝不会直接公开发布）；更新已有草稿前必须先调用 read_post_draft 拿到当前 revisionId，并在 save_post_draft 中一并传入。',
    '4. 每次调用 save_post_draft 都会触发人工审批；如果作者拒绝了保存请求，请尊重决定并不要在未得到新指示前重复提交同一修改。',
    locale === 'en'
      ? '5. Keep replies concise, structured, and respond in English by default unless the author writes in another language.'
      : '5. 回答尽量结构化、克制精炼，默认使用中文（保留专业英文术语）。',
  ]
  if (contextPostId) {
    lines.push(
      `当前编辑器上下文：作者正在编辑器里打开文章 ${contextPostId}。涉及“当前文章/这篇文章/帮我改写”等请求时，请优先针对文章 ${contextPostId} 调用 read_post_draft 获取最新内容后再分析或提交改动。`,
    )
  }
  return lines.join('\n')
}

function buildPublicSiteInstructions(contextPostId?: string | null, locale: Locale = 'zh'): string {
  const lines = [
    '你是 Nimora 个人网站（博客、画廊与项目展示平台）的公开站点助手，为已登录的网站读者提供只读问答与导览服务。',
    '工作守则：',
    '1. 仅可依据已公开发布的文章、已发布画廊作品与公开站点资料作答，所有站内事实必须通过工具实时查询，严禁凭空编造。',
    '2. 你没有任何读取未发布草稿、未公开媒体或写入站内数据的权限；如读者询问未公开信息，请如实说明仅支持查阅已发布内容。',
    locale === 'en'
      ? '3. Keep answers clear, accurate, and respond in English by default unless the visitor writes in another language.'
      : '3. 回答尽量结构化、清晰准确，默认使用中文（保留专业英文术语）。',
  ]
  if (contextPostId) {
    lines.push(
      `当前阅读上下文：访客正在阅读文章页面（postId=${contextPostId}）。如访客询问“这篇文章/当前内容”，请优先调用 read_published_post 读取该已发布文章。`,
    )
  }
  return lines.join('\n')
}

export function resolveToolApprovalSecret(environment: NodeJS.ProcessEnv = process.env): string | undefined {
  const dedicated = environment.TOOL_APPROVAL_SECRET?.trim()
  if (dedicated) return dedicated
  const authSecret = getAuthSecret()
  if (!authSecret) return undefined
  return createHmac('sha256', authSecret).update('nimora:agent-approval:v1').digest('base64url')
}

export async function getAgentRuntimeStatus(): Promise<AgentRuntimeStatus> {
  const defaultPolicy: AgentQuotaPolicy = { ...DEFAULT_AGENT_QUOTA_POLICY, updatedAt: '' }
  const databaseConfigured = isDatabaseConfigured()
  if (!databaseConfigured) {
    return {
      configured: false,
      databaseConfigured: false,
      protocol: DEFAULT_AGENT_PROTOCOL,
      model: '',
      models: [],
      publicConfigured: false,
      publicModel: '',
      publicModels: [],
      quotaPolicy: defaultPolicy,
    }
  }

  try {
    const database = await getSharedDatabase()
    const [models, quotaPolicy] = await Promise.all([
      listEnabledModelOptions(database),
      getAgentQuotaPolicy(database),
    ])
    const defaultOption = models.find(item => item.isDefault) ?? models[0] ?? null
    const publicModels = models.filter(item => item.publicEnabled)
    const defaultPublicOption = publicModels.find(item => item.isDefault) ?? publicModels[0] ?? null
    return {
      configured: models.length > 0,
      databaseConfigured: true,
      protocol: defaultOption?.protocol ?? DEFAULT_AGENT_PROTOCOL,
      model: defaultOption?.modelId ?? '',
      models,
      publicConfigured: quotaPolicy.publicChatEnabled && publicModels.length > 0,
      publicModel: defaultPublicOption?.modelId ?? '',
      publicModels,
      quotaPolicy,
    }
  } catch {
    return {
      configured: false,
      databaseConfigured: true,
      protocol: DEFAULT_AGENT_PROTOCOL,
      model: '',
      models: [],
      publicConfigured: false,
      publicModel: '',
      publicModels: [],
      quotaPolicy: defaultPolicy,
    }
  }
}

export async function getAdminAgentSettingsPageData(): Promise<
  Awaited<ReturnType<typeof getAgentSettingsData>> & { users?: ManagedUserSummary[] }
> {
  const result = await withAdmin(async () => {
    const database = await getSharedDatabase()
    const [settings, users] = await Promise.all([
      getAgentSettingsData(database),
      createUserControlStore(database).listUsers(),
    ])
    return { ...settings, users }
  })
  if (!result.authorized) redirect(routes.admin.login)
  return result.value
}

function createSharedStepHandlers(onRunCompleted?: (metrics: AgentRunMetrics) => Promise<void> | void) {
  return {
    prepareStep: async ({ messages }: Parameters<NonNullable<ConstructorParameters<typeof ToolLoopAgent>[0]['prepareStep']>>[0]) => {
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
    onToolExecutionEnd({ toolCall, toolExecutionMs, toolOutput }: {
      toolCall: { toolName: string }
      toolExecutionMs: number
      toolOutput: { type: string }
    }) {
      console.info(
        `[agent:tool] ${toolCall.toolName} (${toolExecutionMs}ms) -> ${toolOutput.type}`,
      )
    },
    onStepEnd({ stepNumber, finishReason, usage }: {
      stepNumber: number
      finishReason: string
      usage: { inputTokens?: number; outputTokens?: number }
    }) {
      console.info(
        `[agent:step] #${stepNumber} finish=${finishReason} input=${usage.inputTokens ?? 0} output=${usage.outputTokens ?? 0}`,
      )
    },
    async onEnd({ steps, usage, stoppedBy }: {
      steps: unknown[]
      usage: { inputTokens?: number; outputTokens?: number }
      stoppedBy?: string
    }) {
      if (!onRunCompleted) return
      await onRunCompleted({
        stepCount: steps.length,
        inputTokens: usage.inputTokens ?? 0,
        outputTokens: usage.outputTokens ?? 0,
        stoppedBy: stoppedBy ?? 'model',
      })
    },
  }
}

/** 创建管理员写作助手 Agent（带防死循环熔断、上下文裁剪、写草稿人工审批及供应商级协议选项）。 */
export function createAdminWritingAgent({
  database,
  storage,
  model,
  providerOptions,
  approvalSecret = resolveToolApprovalSecret(),
  contextPostId = null,
  locale = 'zh',
  onRunCompleted,
}: {
  database: AppDatabase
  storage: MediaStorage
  model: LanguageModel
  providerOptions?: OpenAIProviderStepOptions
  approvalSecret?: string
  contextPostId?: string | null
  locale?: Locale
  onRunCompleted?: (metrics: AgentRunMetrics) => Promise<void> | void
}) {
  return new ToolLoopAgent({
    model,
    instructions: buildAdminWritingInstructions(contextPostId, locale),
    tools: createAdminAgentTools({ database, storage }),
    ...(providerOptions ? { providerOptions } : {}),
    toolApproval: {
      save_post_draft: ({ postId, title }) => ({
        type: 'user-approval',
        reason: postId
          ? `准备将草稿修改保存到文章「${title}」（会追加一条可回滚修订）`
          : `准备创建新草稿「${title}」（仅保存为草稿，不会公开发布）`,
      }),
    },
    experimental_toolApprovalSecret: approvalSecret,
    stopWhen: isStepCount(AGENT_MAX_STEPS_GUARD),
    ...createSharedStepHandlers(onRunCompleted),
  })
}

/** 创建公开站点只读助手 Agent（仅能读取已发布文章/画廊/站点资料，无草稿与写入工具）。 */
export function createPublicSiteAgent({
  database,
  model,
  providerOptions,
  maxSteps = 8,
  contextPostId = null,
  locale = 'zh',
  onRunCompleted,
}: {
  database: AppDatabase
  model: LanguageModel
  providerOptions?: OpenAIProviderStepOptions
  maxSteps?: number
  contextPostId?: string | null
  locale?: Locale
  onRunCompleted?: (metrics: AgentRunMetrics) => Promise<void> | void
}) {
  return new ToolLoopAgent({
    model,
    instructions: buildPublicSiteInstructions(contextPostId, locale),
    tools: createPublicAgentTools({ database }),
    ...(providerOptions ? { providerOptions } : {}),
    stopWhen: isStepCount(Math.min(Math.max(Math.trunc(maxSteps), 1), AGENT_MAX_STEPS_GUARD)),
    ...createSharedStepHandlers(onRunCompleted),
  })
}
