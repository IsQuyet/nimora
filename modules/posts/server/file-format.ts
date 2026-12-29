import { parseDocument, stringify } from 'yaml'
import { z } from 'zod'
import {
  articleDateSchema,
  normalizeArticleDate,
  postContentSchema,
  postIdSchema,
  type ImportPostSeedInput,
  type ParsedMarkdownPost,
  type PostContentInput,
} from '../model'

export const POST_FILE_FORMAT = 'nimora-post/v2'

const flexibleDateField = z.union([z.string(), z.date(), z.null()]).optional()

const postFileMetadataSchema = z.strictObject({
  format: z.literal(POST_FILE_FORMAT).default(POST_FILE_FORMAT),
  id: postIdSchema.optional(),
  title: z.string({ error: 'The title must be text.' }).optional(),
  date: flexibleDateField,
  category: postContentSchema.shape.category,
  tags: postContentSchema.shape.tags,
  coverImage: postContentSchema.shape.coverImage,
})

type MarkdownFileResult =
  | { success: true; data: ParsedMarkdownPost }
  | { success: false; message: string }

type ExtractedHeading = {
  text: string
  atStart: boolean
  bodyWithoutLeadingHeading: string
}

function stripLeadingBlankLines(value: string): string {
  return value.replace(/^(?:[ \t]*\r?\n)+/, '')
}

/** 扫描文档顶层 Markdown 块（跳过围栏代码与引用块），提取第一个 ATX 或 Setext 一级标题。 */
function extractTopLevelH1(body: string): ExtractedHeading | null {
  const lines = body.split(/\r?\n/)
  let activeFenceChar: '`' | '~' | null = null
  let activeFenceLen = 0
  let seenContentBefore = false

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? ''

    if (!activeFenceChar) {
      const openFence = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line)
      if (openFence) {
        activeFenceChar = openFence[1][0] as '`' | '~'
        activeFenceLen = openFence[1].length
        seenContentBefore = true
        continue
      }

      if (/^[ \t]*$/.test(line)) {
        continue
      }

      // ATX H1：# Title（可选尾部 #）
      const atx = /^[ \t]{0,3}#[ \t]+(.+?)(?:[ \t]+#+[ \t]*)?$/.exec(line)
      if (atx) {
        const text = atx[1].trim()
        if (text) {
          const rest = stripLeadingBlankLines(lines.slice(i + 1).join('\n'))
          return {
            text,
            atStart: !seenContentBefore,
            bodyWithoutLeadingHeading: !seenContentBefore ? rest : body,
          }
        }
      }

      // Setext H1：Title\n===（不能是引用或列表开头）
      const nextLine = lines[i + 1]
      if (
        nextLine !== undefined &&
        !/^[ \t]{0,3}(?:>|[-*+][ \t]|\d+\.[ \t])/.test(line) &&
        /^[ \t]{0,3}={2,}[ \t]*$/.test(nextLine)
      ) {
        const text = line.trim()
        if (text) {
          const rest = stripLeadingBlankLines(lines.slice(i + 2).join('\n'))
          return {
            text,
            atStart: !seenContentBefore,
            bodyWithoutLeadingHeading: !seenContentBefore ? rest : body,
          }
        }
      }

      seenContentBefore = true
      continue
    }

    const closePattern =
      activeFenceChar === '`'
        ? new RegExp(`^[ \\t]{0,3}\`{${activeFenceLen},}[ \\t]*$`)
        : new RegExp(`^[ \\t]{0,3}~{${activeFenceLen},}[ \\t]*$`)
    if (closePattern.test(line)) {
      activeFenceChar = null
      activeFenceLen = 0
    }
  }

  return null
}

function resolveDate(rawDate: string | Date | null | undefined):
  | { ok: true; value: string | null }
  | { ok: false; message: string } {
  if (rawDate === undefined || rawDate === null) return { ok: true, value: null }
  if (typeof rawDate === 'string' && rawDate.trim() === '') return { ok: true, value: null }
  const normalized = normalizeArticleDate(rawDate)
  if (!normalized || !articleDateSchema.safeParse(normalized).success) {
    return { ok: false, message: 'Enter a valid date in YYYY-MM-DD format.' }
  }
  return { ok: true, value: normalized }
}

/**
 * 解析原生 Markdown 或带 YAML Front Matter 的文章文件：
 * - Front Matter 可选；存在 H1 时 H1 优先并派生 title；无 H1 但有 title 时采用 title；
 * - 位于文档开头的文章主标题 H1 在进入内部统一模型时剥离，避免页头与正文重复显示，导出时自动补全。
 */
export function parseMarkdownFile(source: string): MarkdownFileResult {
  const documentSource = source.charCodeAt(0) === 0xFEFF ? source.slice(1) : source
  let rawMetadata: Record<string, unknown> = {}
  let rawBody = documentSource

  const opening = /^---[ \t]*\r?\n/.exec(documentSource)
  if (opening) {
    const remaining = documentSource.slice(opening[0].length)
    const closing = /(?<=^|\n)---[ \t]*(?:\r?\n|$)/.exec(remaining)
    if (!closing) {
      return { success: false, message: 'The YAML front matter is missing its closing delimiter.' }
    }
    try {
      const document = parseDocument(remaining.slice(0, closing.index), { schema: 'core', uniqueKeys: true })
      if (document.errors.length || document.warnings.length) {
        return { success: false, message: 'The YAML front matter is invalid.' }
      }
      const parsedYaml = document.toJS({ maxAliasCount: 100 })
      if (parsedYaml !== null && parsedYaml !== undefined) {
        if (typeof parsedYaml !== 'object' || Array.isArray(parsedYaml)) {
          return { success: false, message: 'The YAML front matter must be a mapping of metadata fields.' }
        }
        rawMetadata = parsedYaml as Record<string, unknown>
      }
    } catch {
      return { success: false, message: 'The YAML front matter is invalid.' }
    }
    rawBody = remaining.slice(closing.index + closing[0].length)
  }

  const parsedMeta = postFileMetadataSchema.safeParse(rawMetadata)
  if (!parsedMeta.success) {
    return { success: false, message: parsedMeta.error.issues.map(issue => issue.message).join(' ') }
  }

  const dateResult = resolveDate(parsedMeta.data.date)
  if (!dateResult.ok) {
    return { success: false, message: dateResult.message }
  }

  const heading = extractTopLevelH1(rawBody)
  const frontMatterTitle = parsedMeta.data.title?.trim() ?? ''
  // 规则：H1 优先，与 title 双向补全。
  const title = heading?.atStart
    ? heading.text
    : frontMatterTitle || heading?.text || ''

  if (!title) {
    return { success: false, message: 'Enter a title or start the document with a level-1 heading (# Title).' }
  }

  const body = heading?.atStart ? heading.bodyWithoutLeadingHeading : rawBody
  const validated = postContentSchema.safeParse({
    title,
    date: dateResult.value,
    category: parsedMeta.data.category,
    tags: parsedMeta.data.tags,
    coverImage: parsedMeta.data.coverImage,
    body,
  })
  if (!validated.success) {
    return { success: false, message: validated.error.issues.map(issue => issue.message).join(' ') }
  }

  return {
    success: true,
    data: {
      ...(parsedMeta.data.id === undefined ? {} : { id: parsedMeta.data.id }),
      ...validated.data,
    },
  }
}

function buildBodyWithHeading(title: string, body: string): string {
  const existing = extractTopLevelH1(body)
  if (existing?.atStart && existing.text === title.trim()) {
    return body
  }
  const trimmedBody = body.replace(/^(?:[ \t]*\r?\n)+/, '')
  return trimmedBody ? `# ${title.trim()}\n\n${trimmedBody}` : `# ${title.trim()}\n`
}

function formatFrontMatter(fields: Record<string, unknown>): string {
  const yaml = stringify(fields, {
    lineWidth: 0,
    defaultStringType: 'QUOTE_DOUBLE',
    defaultKeyType: 'PLAIN',
  })
  return `---\n${yaml}---\n`
}

/** 序列化服务器文章为可往返导入的 `nimora-post/v2` Markdown 文件（含系统元数据 id、format 与补全后的 H1）。 */
export function serializeMarkdownFile(input: ImportPostSeedInput): string {
  const id = postIdSchema.parse(input.id)
  const content = postContentSchema.parse(input)
  const frontMatter = formatFrontMatter({
    format: POST_FILE_FORMAT,
    id,
    title: content.title,
    ...(content.date ? { date: content.date } : {}),
    ...(content.category ? { category: content.category } : {}),
    ...(content.tags.length > 0 ? { tags: content.tags } : {}),
    ...(content.coverImage ? { coverImage: content.coverImage } : {}),
  })
  return `${frontMatter}\n${buildBodyWithHeading(content.title, content.body)}`
}

/** 序列化独立本地草稿为纯作者 Markdown 文件（不携带系统 id / format，不与特定服务器文章绑定）。 */
export function serializeDraftMarkdownFile(input: PostContentInput): string {
  const content = postContentSchema.parse(input)
  const frontMatter = formatFrontMatter({
    title: content.title,
    ...(content.date ? { date: content.date } : {}),
    ...(content.category ? { category: content.category } : {}),
    ...(content.tags.length > 0 ? { tags: content.tags } : {}),
    ...(content.coverImage ? { coverImage: content.coverImage } : {}),
  })
  return `${frontMatter}\n${buildBodyWithHeading(content.title, content.body)}`
}
