import { MAX_TOOL_BODY_CHARS, type PostTocEntry } from './model'

export const MIN_TOOL_SLICE_LIMIT = 200
const MAX_TOC_ENTRIES = 80

/**
 * 从 Markdown 正文提取标题大纲（跳过代码围栏），同时记录每个标题在原文中的精确字符偏移量 `charOffset`，
 * 便于模型直接按 `offset` 跳转分段读取超长文章的后半段或结尾。
 */
export function extractMarkdownToc(markdown: string): PostTocEntry[] {
  const entries: PostTocEntry[] = []
  let activeFenceChar: '`' | '~' | null = null
  let activeFenceLength = 0
  let cursor = 0

  while (cursor <= markdown.length && entries.length < MAX_TOC_ENTRIES) {
    const newlineIdx = markdown.indexOf('\n', cursor)
    const lineEnd = newlineIdx === -1 ? markdown.length : newlineIdx
    const rawLine = markdown.slice(cursor, lineEnd)
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine

    if (!activeFenceChar) {
      const openFence = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line)
      if (openFence) {
        activeFenceChar = openFence[1][0] as '`' | '~'
        activeFenceLength = openFence[1].length
      } else {
        const heading = /^[ \t]{0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/.exec(line)
        if (heading) {
          entries.push({
            level: heading[1].length,
            text: heading[2].trim(),
            charOffset: cursor,
          })
        }
      }
    } else {
      const closePattern =
        activeFenceChar === '`'
          ? new RegExp(`^[ \\t]{0,3}\`{${activeFenceLength},}[ \\t]*$`)
          : new RegExp(`^[ \\t]{0,3}~{${activeFenceLength},}[ \\t]*$`)
      if (closePattern.test(line)) {
        activeFenceChar = null
        activeFenceLength = 0
      }
    }

    if (newlineIdx === -1) break
    cursor = newlineIdx + 1
  }

  return entries
}

export function formatTocLines(toc: ReadonlyArray<PostTocEntry>): string {
  if (toc.length === 0) return '(无标题大纲)'
  return toc
    .map(item => `${'  '.repeat(Math.max(0, item.level - 1))}- ${'#'.repeat(item.level)} ${item.text} (offset=${item.charOffset})`)
    .join('\n')
}

export type SlicedPostBody = {
  text: string
  truncated: boolean
  originalChars: number
  offset: number
  nextOffset: number | null
  toc: PostTocEntry[]
}

/**
 * 对文章正文执行有界分段切片：
 * - 单次返回最多 `MAX_TOOL_BODY_CHARS`（8,000 字符），严守上下文预算；
 * - 未超长且 `offset = 0` 时零额外开销原样返回；
 * - 超长或从非零偏移读取时附带全文 TOC 大纲、`originalChars` 与 `nextOffset` 续读提示。
 */
export function slicePostBody(
  body: string,
  options: { offset?: number; limit?: number } = {},
): SlicedPostBody {
  const originalChars = body.length
  const offset = Math.max(0, Math.trunc(options.offset ?? 0))
  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? MAX_TOOL_BODY_CHARS), MIN_TOOL_SLICE_LIMIT),
    MAX_TOOL_BODY_CHARS,
  )

  if (offset === 0 && originalChars <= limit) {
    return {
      text: body,
      truncated: false,
      originalChars,
      offset: 0,
      nextOffset: null,
      toc: [],
    }
  }

  const toc = extractMarkdownToc(body)
  if (offset >= originalChars) {
    return {
      text: `[offset=${offset} 已到达或超过正文末尾（全文共 ${originalChars} 字符）]`,
      truncated: true,
      originalChars,
      offset,
      nextOffset: null,
      toc,
    }
  }

  const endOffset = Math.min(originalChars, offset + limit)
  const chunk = body.slice(offset, endOffset)
  const nextOffset = endOffset < originalChars ? endOffset : null
  const rangeNote = nextOffset !== null
    ? `...[正文已分段截断：当前为 ${offset}..${endOffset} / 全文 ${originalChars} 字符；如需继续阅读后文，请传 offset=${nextOffset} 或参考下方大纲偏移量]`
    : `...[正文分段末尾：当前为 ${offset}..${endOffset} / 全文 ${originalChars} 字符，已读至文末]`

  return {
    text: `${chunk}\n\n${rangeNote}`,
    truncated: true,
    originalChars,
    offset,
    nextOffset,
    toc,
  }
}
