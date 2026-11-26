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

export const DEFAULT_AGENT_MODELS: Record<AgentProtocol, string> = {
  'openai-responses': 'gpt-4.1-mini',
  'openai-chat': 'gpt-4.1-mini',
  anthropic: 'claude-sonnet-4-5',
  google: 'gemini-2.5-flash',
}

export const DEFAULT_AGENT_MODEL = DEFAULT_AGENT_MODELS[DEFAULT_AGENT_PROTOCOL]
export const ADMIN_AGENT_MAX_STEPS = 6
export const MAX_TOOL_BODY_CHARS = 8000
export const AGENT_PRUNE_AFTER_MESSAGES = 8
export const NEW_CONVERSATION_TITLE = 'New conversation'

export const ADMIN_AGENT_SUGGESTIONS = [
  '盘点所有文章（含未发布草稿），告诉我哪些还没发布或有未发布修改',
  '看看媒体库里有哪些现成图片，帮我挑一张适合技术架构文章的配图写法',
  '先查媒体库配图，帮我拟一篇关于 Nimora Agent Harness 的草稿并提交保存审批',
] as const

export const agentToolInputSchemas = {
  search_site: z.strictObject({
    q: z.string().trim().min(1).max(120).describe('检索关键词'),
    scope: z.enum(['all', 'posts', 'gallery']).describe('搜索范围'),
  }),
  list_all_posts: z.strictObject({}),
  read_post_draft: z.strictObject({
    postId: z.string().uuid().describe('文章 UUID'),
  }),
  list_published_gallery: z.strictObject({}),
  list_media_assets: z.strictObject({}),
  get_site_config: z.strictObject({}),
  save_post_draft: z.strictObject({
    postId: z
      .string()
      .uuid()
      .nullable()
      .describe('要更新的文章 UUID；创建全新草稿时传 null。'),
    expectedRevisionId: z
      .number()
      .int()
      .positive()
      .nullable()
      .describe('更新已有草稿时传入从 read_post_draft 读到的 revisionId（用于乐观锁）；新建草稿传 null。'),
    title: z.string().trim().min(1).describe('文章标题'),
    description: z.string().describe('文章摘要描述（可为空字符串）'),
    body: z.string().describe('文章 Markdown 正文'),
  }),
} as const

export type SearchSiteToolOutput = {
  total: number
  hits: Array<
    | {
        kind: 'post'
        id: string
        title: string
        description: string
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
    description: string
    status: 'draft' | 'published' | 'modified'
    updatedAt: string
  }>
}

export type AdminDraftOutput =
  | {
      found: true
      id: string
      revisionId: number
      title: string
      description: string
      body: string
      truncated: boolean
      originalChars: number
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
      action: 'created' | 'updated'
      draft: {
        id: string
        revisionId: number
        title: string
        description: string
        updatedAt: string
      }
      editorHref: string
      historyHref: string
    }
  | {
      status: 'conflict'
      message: string
      currentRevisionId: number | null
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
}

export type AdminAgentToolName = keyof AdminAgentUITools
export type AdminAgentUIMessage = UIMessage<unknown, never, AdminAgentUITools>

export const AGENT_TOOL_LABELS: Record<AdminAgentToolName, string> = {
  search_site: 'Search published site',
  list_all_posts: 'List all posts & drafts',
  read_post_draft: 'Read draft post',
  list_published_gallery: 'List published gallery',
  list_media_assets: 'List media assets',
  get_site_config: 'Read site config',
  save_post_draft: 'Save draft post',
}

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
