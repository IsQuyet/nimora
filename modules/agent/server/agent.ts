import 'server-only'
import { createHmac } from 'node:crypto'
import { createOpenAI } from '@ai-sdk/openai'
import { isStepCount, ToolLoopAgent, type LanguageModel } from 'ai'
import { redirect } from 'next/navigation'
import { routes } from '@/lib/routes'
import type { AppDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { withAdmin } from '@/modules/auth/server/admin'
import { getAuthSecret } from '@/modules/auth/server/secret'
import type { MediaStorage } from '@/modules/media/server/storage'
import { ADMIN_AGENT_MAX_STEPS, DEFAULT_AGENT_MODEL } from '../model'
import { createAdminAgentTools } from './tools'

const ADMIN_WRITING_INSTRUCTIONS = [
  '你是 Nimora 个人网站（博客、画廊与项目展示平台）的作者写作助手，目前正在管理员后台协助作者工作。',
  '工作守则：',
  '1. 所有站内事实（文章标题、UUID、草稿状态、媒体 ID、项目经历）必须通过工具实时查询，严禁凭空编造。',
  '2. 当作者需要推荐或插入配图时，必须先调用 list_media_assets 或 list_published_gallery，并直接使用工具返回的 Markdown 图片语法（如 ![alt](/media/<id>)）。',
  '3. 你可以使用 save_post_draft 工具创建新草稿或更新现有草稿（绝不会直接公开发布）；更新已有草稿前必须先调用 read_post_draft 拿到当前 revisionId，并在 save_post_draft 中一并传入。',
  '4. 每次调用 save_post_draft 都会触发人工审批；如果作者拒绝了保存请求，请尊重决定并不要在未得到新指示前重复提交同一修改。',
  '5. 回答尽量结构化、克制精炼，默认使用中文（保留专业英文术语）。',
].join('\n')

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

export async function getAdminAgentPageState() {
  const result = await withAdmin(() => ({
    configured: isAgentConfigured(),
    model: resolveAgentModelName(),
    databaseConfigured: isDatabaseConfigured(),
  }))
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

/** 创建管理员写作助手 Agent（带步数熔断、写草稿人工审批及 HMAC 审批签名）。 */
export function createAdminWritingAgent({
  database,
  storage,
  model,
  approvalSecret = resolveToolApprovalSecret(),
}: {
  database: AppDatabase
  storage: MediaStorage
  model?: LanguageModel
  approvalSecret?: string
}) {
  return new ToolLoopAgent({
    model: model ?? resolveAgentLanguageModel(),
    instructions: ADMIN_WRITING_INSTRUCTIONS,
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
  })
}
