import { z } from 'zod'
import { MEDIA_PATH_PREFIX } from '@/lib/routes'

const text = z.string({ error: 'The article fields must contain text.' })

export const MAX_POST_VERSIONS = 3
export const MAX_LOCAL_DRAFTS = 5

export function isValidCoverImage(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return true
  if (trimmed.startsWith(MEDIA_PATH_PREFIX)) {
    return z.uuid().safeParse(trimmed.slice(MEDIA_PATH_PREFIX.length)).success
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

export function isValidCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const parsed = new Date(Date.UTC(year, month - 1, day))
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  )
}

export const articleDateSchema = z
  .string({ error: 'Enter a valid date in YYYY-MM-DD format.' })
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'Enter a valid date in YYYY-MM-DD format.' })
  .refine(isValidCalendarDate, { error: 'Enter a valid date in YYYY-MM-DD format.' })

/** 将作者输入的日期或历史 ISO 时间戳规范为纯日期 YYYY-MM-DD；空值返回 null。 */
export function normalizeArticleDate(value: string | Date | null | undefined): string | null {
  if (value === null || value === undefined) return null
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null
    return value.toISOString().slice(0, 10)
  }
  const trimmed = value.trim()
  if (!trimmed) return null
  if (isValidCalendarDate(trimmed)) return trimmed
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
    const candidate = trimmed.slice(0, 10)
    if (isValidCalendarDate(candidate)) return candidate
  }
  return null
}

/** 按配置时区生成当天纯日期 YYYY-MM-DD（用于首次公开文章时自动补全日期）。 */
export function todayArticleDate(now: Date = new Date(), timeZone = process.env.SITE_TIMEZONE?.trim()): string {
  if (timeZone) {
    try {
      const formatted = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(now)
      if (isValidCalendarDate(formatted)) return formatted
    } catch {
      // 无效时区回退 UTC 日期
    }
  }
  return now.toISOString().slice(0, 10)
}

/** 作者编辑态字段（允许标题暂为空，保存本地草稿或 Push 时统一按 `postContentSchema` 校验）。 */
export const postFieldsSchema = z.object(
  {
    title: text,
    date: articleDateSchema.nullable().default(null),
    category: text.default(''),
    tags: z.array(text).default([]),
    coverImage: text.default(''),
    body: text,
  },
  { error: 'The article fields must contain text.' },
)

/** 统一文章作者内容模型：本地草稿、服务器文章、历史版本与文件交换共享同一契约。 */
export const postContentSchema = postFieldsSchema.extend({
  title: text.refine(title => title.trim().length > 0, { error: 'Enter a title.' }),
  coverImage: text.default('').refine(isValidCoverImage, {
    error: 'Enter a valid http(s) URL or /media/ image path.',
  }),
})

export type PostContent = z.infer<typeof postContentSchema>
export type PostContentInput = z.input<typeof postContentSchema>

export const postContentFields = postContentSchema.keyof().options

export function normalizePostContent(content: PostContentInput): PostContent {
  return {
    title: content.title,
    date: content.date ?? null,
    category: content.category ?? '',
    tags: [...(content.tags ?? [])],
    coverImage: content.coverImage ?? '',
    body: content.body,
  }
}

export function samePostContent(left: PostContent, right: PostContent): boolean {
  return (
    left.title === right.title &&
    left.date === right.date &&
    left.body === right.body &&
    left.category === right.category &&
    left.coverImage === right.coverImage &&
    left.tags.length === right.tags.length &&
    left.tags.every((tag, index) => tag === right.tags[index])
  )
}

/** 从 Markdown 正文派生纯文本摘要，供列表、搜索、SEO 与社交分享统一消费。 */
export function derivePostExcerpt(body: string, maxLength = 160): string {
  const plain = body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/^\s{0,3}\[\^[^\]]+\]:.*(?:\r?\n(?: {2,}|\t).*)*$/gm, ' ')
    .replace(/^\s{0,3}\[[^\]]+\]:\s*\S+.*$/gm, ' ')
    .replace(/```[^\n]*\n[\s\S]*?```/g, ' ')
    .replace(/~~~[^\n]*\n[\s\S]*?~~~/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[\^[^\]]+\]/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^\s{0,3}>[ \t]*\[!(?:note|tip|important|warning|caution)\][ \t]*$/gim, ' ')
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s*|(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?)/gm, '')
    .replace(/[*~]+/g, '')
    .replace(/(^|[\s(])_+|_+($|[\s).,!?;:])/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim()

  if (!plain) return ''
  if (plain.length <= maxLength) return plain
  return `${plain.slice(0, maxLength).trimEnd()}…`
}

export const postIdSchema = z.uuid({ error: 'The post ID must be a UUID.' })
export const versionIdSchema = z.uuid({ error: 'The version ID must be a UUID.' })
export const postVisibilitySchema = z.enum(['public', 'private'])
export type PostVisibility = z.infer<typeof postVisibilitySchema>

/** 格式化类似 Git 短 SHA 的版本标识（取 UUID 十六进制前 7 位，同组冲突时自动延长）。 */
export function formatShortVersionId(id: string, allIds: readonly string[] = []): string {
  const hex = id.replaceAll('-', '').toLowerCase()
  const others = allIds
    .filter(other => other !== id)
    .map(other => other.replaceAll('-', '').toLowerCase())
  for (let len = 7; len <= hex.length; len += 1) {
    const prefix = hex.slice(0, len)
    if (!others.some(other => other.startsWith(prefix))) {
      return prefix
    }
  }
  return hex
}

export const postVersionSchema = postContentSchema.extend({
  id: versionIdSchema,
  postId: postIdSchema,
  seq: z.number().int().positive(),
  createdAt: z.iso.datetime(),
}).strict()

export type PostVersion = z.infer<typeof postVersionSchema>

export const serverPostSchema = postContentSchema.extend({
  id: postIdSchema,
  visibility: postVisibilitySchema,
  currentVersionId: versionIdSchema,
  writeGeneration: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).strict()

export type ServerPost = z.infer<typeof serverPostSchema>

export type PublicPost = ServerPost & {
  visibility: 'public'
  date: string
  excerpt: string
}

export type PostSummary = {
  id: string
  title: string
  excerpt: string
  date: string | null
  category: string
  tags: string[]
  coverImage: string
  visibility: PostVisibility
  currentVersionId: string
  versionCount: number
  updatedAt: string
}

export type PublicPostSummary = {
  id: string
  title: string
  excerpt: string
  date: string
  category: string
  tags: string[]
  coverImage: string
}

export type PostLinkRelation = 'mutual' | 'outgoing' | 'incoming'

export type PublishedPostReference = {
  id: string
  title: string
  date: string
}

export type PublishedPostConnection = PublishedPostReference & {
  relation: PostLinkRelation
}

export type PublishedPostReadingFooter = {
  connections: PublishedPostConnection[]
  newer: PublishedPostReference | null
  older: PublishedPostReference | null
}

export type PostMutationResult<T> =
  | { status: 'success'; value: T }
  | { status: 'missing' }
  | { status: 'conflict' }

export const identifiedPostContentSchema = postContentSchema.extend({ id: postIdSchema })
export type ImportPostInput = z.infer<typeof identifiedPostContentSchema>
export type ImportPostSeedInput = z.input<typeof identifiedPostContentSchema>

export type ParsedMarkdownPost = PostContent & {
  id?: string
}
