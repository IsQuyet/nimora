import type { UIMessage } from 'ai'
import { z } from 'zod'
import type { SiteConfig } from '@/modules/site/site-model'

export const AGENT_PROTOCOLS = [
  'openai-responses',
  'openai-chat',
  'anthropic',
  'google',
] as const

export type AgentProtocol = (typeof AGENT_PROTOCOLS)[number]

export const DEFAULT_AGENT_PROTOCOL: AgentProtocol = 'openai-responses'

export const AGENT_REASONING_LEVELS = ['none', 'low', 'medium', 'high'] as const
export type AgentReasoningLevel = (typeof AGENT_REASONING_LEVELS)[number]
export const DEFAULT_AGENT_REASONING: AgentReasoningLevel = 'medium'

export const DEFAULT_AGENT_MODELS: Record<AgentProtocol, string> = {
  'openai-responses': 'gpt-4.1-mini',
  'openai-chat': 'gpt-4.1-mini',
  anthropic: 'claude-sonnet-4-5',
  google: 'gemini-2.5-flash',
}

export const DEFAULT_AGENT_MODEL = DEFAULT_AGENT_MODELS[DEFAULT_AGENT_PROTOCOL]
/** 防死循环熔断阈值（不再用 6 步人为截断正常长链路工具调用）。 */
export const AGENT_MAX_STEPS_GUARD = 40
export const MAX_TOOL_BODY_CHARS = 8000
export const AGENT_PRUNE_AFTER_MESSAGES = 8
export const NEW_CONVERSATION_TITLE = 'New conversation'

export const ADMIN_AGENT_SUGGESTIONS = [
  '盘点所有文章（含公开与私密），告诉我近期各篇的状态与主题',
  '看看媒体库里有哪些现成图片，帮我挑一张适合技术架构文章的配图写法',
  '先查媒体库配图，帮我拟一篇关于 Nimora Agent Harness 的私密草稿并提交保存审批',
] as const

export const PUBLIC_AGENT_SUGGESTIONS = [
  '这个网站有哪些已发布的博客文章？帮我按主题梳理一下',
  '介绍一下作者的背景、主要项目经历和技术栈',
  '最近画廊里有哪些公开发布的作品？',
] as const

export type PostTocEntry = {
  level: number
  text: string
  charOffset: number
}

export const agentToolInputSchemas = {
  search_site: z.strictObject({
    q: z.string().trim().min(1).max(120).describe('检索关键词'),
    scope: z.enum(['all', 'posts', 'gallery']).describe('搜索范围'),
  }),
  list_all_posts: z.strictObject({}),
  list_published_posts: z.strictObject({}),
  read_post_draft: z.strictObject({
    postId: z.string().uuid().describe('文章 UUID'),
    offset: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe('起始字符偏移量（默认 0），用于分段续读超长草稿后半段或按大纲 charOffset 跳转'),
    limit: z
      .number()
      .int()
      .min(200)
      .max(MAX_TOOL_BODY_CHARS)
      .optional()
      .describe(`本次读取的最大字符数（默认 ${MAX_TOOL_BODY_CHARS}）`),
  }),
  read_published_post: z.strictObject({
    postId: z.string().uuid().describe('已发布文章 UUID'),
    offset: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe('起始字符偏移量（默认 0），用于分段续读超长文章后半段或按大纲 charOffset 跳转'),
    limit: z
      .number()
      .int()
      .min(200)
      .max(MAX_TOOL_BODY_CHARS)
      .optional()
      .describe(`本次读取的最大字符数（默认 ${MAX_TOOL_BODY_CHARS}）`),
  }),
  list_published_gallery: z.strictObject({}),
  list_media_assets: z.strictObject({}),
  get_site_config: z.strictObject({}),
  save_post_draft: z.strictObject({
    postId: z
      .string()
      .uuid()
      .nullable()
      .describe('要生成改稿提案的文章 UUID；创建全新私密文章时传 null。'),
    expectedVersionId: z
      .string()
      .uuid()
      .nullable()
      .describe('修改已有文章时传入从 read_post_draft 读到的 versionId（用于基线校验）；新建私密文章传 null。'),
    title: z.string().trim().min(1).describe('文章标题'),
    body: z.string().describe('文章 Markdown 正文'),
  }),
  patch_post_draft: z.strictObject({
    postId: z.string().uuid().describe('要局部修改的文章 UUID'),
    expectedVersionId: z
      .string()
      .uuid()
      .describe('从 read_post_draft 读到的最新文章 versionId（基线校验，必填）'),
    title: z.string().trim().min(1).optional().describe('可选：同时修改文章标题'),
    edits: z
      .array(
        z.strictObject({
          target: z
            .string()
            .min(1)
            .describe('原文中精确唯一出现的最小上下文片段（建议 20~60 字），切勿整段几百字冗余抄写'),
          replacement: z.string().describe('替换后的片段内容（传空字符串表示删除该片段）'),
        }),
      )
      .min(1)
      .max(20)
      .describe('待原子应用的局部替换补丁列表（全部须精确唯一命中且互不重叠）'),
  }),
} as const

export type SearchSiteToolOutput = {
  total: number
  hits: Array<
    | {
        kind: 'post'
        id: string
        title: string
        excerpt: string
        href: string
      }
    | {
        kind: 'gallery'
        id: string
        title: string
        caption: string
        location: string
        href: string
      }
  >
}

export type AdminPostSummaryOutput = {
  posts: Array<{
    id: string
    title: string
    excerpt: string
    date: string | null
    visibility: 'public' | 'private'
    currentVersionId: string
    updatedAt: string
  }>
}

export type PublishedPostSummaryOutput = {
  posts: Array<{
    id: string
    title: string
    excerpt: string
    date: string
  }>
}

export type PublishedPostOutput =
  | {
      found: true
      id: string
      title: string
      excerpt: string
      date: string
      body: string
      truncated: boolean
      originalChars: number
      offset?: number
      nextOffset?: number | null
      toc?: PostTocEntry[]
    }
  | {
      found: false
      message: string
    }

export type AdminDraftOutput =
  | {
      found: true
      id: string
      versionId: string
      visibility: 'public' | 'private'
      title: string
      date: string | null
      body: string
      truncated: boolean
      originalChars: number
      offset?: number
      nextOffset?: number | null
      toc?: PostTocEntry[]
    }
  | {
      found: false
      message: string
    }

export type PublishedGalleryToolOutput = {
  items: Array<{
    id: string
    mediaId: string
    title: string
    caption: string
    location: string
    takenAt: string | null
  }>
}

export type MediaAssetsToolOutput = {
  assets: Array<{
    id: string
    originalName: string
    width: number
    height: number
    markdownImage: string
  }>
}

export type SavePostDraftToolOutput =
  | {
      status: 'saved'
      action: 'created'
      draft: {
        id: string
        versionId: string
        visibility: 'private'
        title: string
        date: string | null
        updatedAt: string
      }
      editorHref: string
      historyHref: string
    }
  | {
      status: 'proposed'
      postId: string
      versionId: string
      title: string
      body: string
      editorHref: string
    }
  | {
      status: 'conflict'
      message: string
      currentVersionId: string | null
    }
  | {
      status: 'invalid'
      message: string
    }

export type AdminAgentUITools = {
  search_site: {
    input: z.infer<typeof agentToolInputSchemas.search_site>
    output: SearchSiteToolOutput
  }
  list_all_posts: {
    input: z.infer<typeof agentToolInputSchemas.list_all_posts>
    output: AdminPostSummaryOutput
  }
  read_post_draft: {
    input: z.infer<typeof agentToolInputSchemas.read_post_draft>
    output: AdminDraftOutput
  }
  list_published_gallery: {
    input: z.infer<typeof agentToolInputSchemas.list_published_gallery>
    output: PublishedGalleryToolOutput
  }
  list_media_assets: {
    input: z.infer<typeof agentToolInputSchemas.list_media_assets>
    output: MediaAssetsToolOutput
  }
  get_site_config: {
    input: z.infer<typeof agentToolInputSchemas.get_site_config>
    output: SiteConfig
  }
  save_post_draft: {
    input: z.infer<typeof agentToolInputSchemas.save_post_draft>
    output: SavePostDraftToolOutput
  }
  patch_post_draft: {
    input: z.infer<typeof agentToolInputSchemas.patch_post_draft>
    output: SavePostDraftToolOutput
  }
}

export type AdminAgentToolName = keyof AdminAgentUITools
export type PublicAgentUITools = {
  search_site: AdminAgentUITools['search_site']
  list_published_posts: {
    input: z.infer<typeof agentToolInputSchemas.list_published_posts>
    output: PublishedPostSummaryOutput
  }
  read_published_post: {
    input: z.infer<typeof agentToolInputSchemas.read_published_post>
    output: PublishedPostOutput
  }
  list_published_gallery: AdminAgentUITools['list_published_gallery']
  get_site_config: AdminAgentUITools['get_site_config']
}
export type PublicAgentToolName = keyof PublicAgentUITools
export type AgentAnyToolName = AdminAgentToolName | PublicAgentToolName
export type AdminAgentUIMessage = UIMessage<unknown, never, AdminAgentUITools>
export type PublicAgentUIMessage = UIMessage<unknown, never, PublicAgentUITools>
export type SharedAgentUIMessage = UIMessage<unknown, never, AdminAgentUITools & PublicAgentUITools>

export type AgentConversationSummary = {
  id: string
  title: string
  postId: string | null
  model: string
  createdAt: string
  updatedAt: string
  messageCount: number
}

export type AgentRunSummary = {
  id: number
  model: string
  stepCount: number
  inputTokens: number
  outputTokens: number
  stoppedBy: string
  createdAt: string
}

export type AgentConversationDetail = {
  conversation: AgentConversationSummary
  messages: AdminAgentUIMessage[]
  runs: AgentRunSummary[]
}

export function deriveConversationTitle(messages: ReadonlyArray<Pick<AdminAgentUIMessage, 'role' | 'parts'>>): string {
  for (const message of messages) {
    if (message.role !== 'user') continue
    const text = message.parts
      .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
      .map(part => part.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (!text) continue
    return text.length > 60 ? `${text.slice(0, 60)}…` : text
  }
  return NEW_CONVERSATION_TITLE
}

/** 对话抽屉模型选择器使用的已启用模型脱敏视图（绝不包含供应商密钥或底层 URL）。 */
export type AgentModelOption = {
  id: string
  providerId: string
  providerName: string
  protocol: AgentProtocol
  modelId: string
  label: string
  isDefault: boolean
  publicEnabled?: boolean
}

export type AgentQuotaStatus = {
  enabled: boolean
  blocked: boolean
  tripped: boolean
  trippedAt: string | null
  trippedReason: string | null
  dailyRequestLimit: number
  dailyTokenLimit: number
  usedRequests: number
  usedTokens: number
  remainingRequests: number
  remainingTokens: number
  maxStepsPerRun: number
  resetsAt: string
}
