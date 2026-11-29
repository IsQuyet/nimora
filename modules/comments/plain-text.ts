export type PlainTextSegment =
  | { kind: 'text'; value: string }
  | { kind: 'link'; value: string; href: string }

const URL_PATTERN = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/g
const TRAILING_PUNCTUATION_PATTERN = /[.,!?;:)\]]+$/

function pushTextSegment(segments: PlainTextSegment[], value: string) {
  if (!value) return
  const previous = segments[segments.length - 1]
  if (previous && previous.kind === 'text') {
    previous.value += value
    return
  }
  segments.push({ kind: 'text', value })
}

/**
 * 将纯文本评论按安全的 http/https 链接拆分为纯文本与链接片段（不做任何 Markdown 或 HTML 解析）。
 */
export function splitPlainTextSegments(body: string): PlainTextSegment[] {
  if (!body) return []
  const segments: PlainTextSegment[] = []
  let lastIndex = 0

  for (const match of body.matchAll(URL_PATTERN)) {
    const start = match.index ?? 0
    let rawUrl = match[0]
    if (start > lastIndex) {
      pushTextSegment(segments, body.slice(lastIndex, start))
    }

    const trailing = rawUrl.match(TRAILING_PUNCTUATION_PATTERN)?.[0] ?? ''
    if (trailing) {
      rawUrl = rawUrl.slice(0, rawUrl.length - trailing.length)
    }

    let safeHref: string | null = null
    if (rawUrl) {
      try {
        const parsed = new URL(rawUrl)
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          safeHref = parsed.toString()
        }
      } catch {
        safeHref = null
      }
    }

    if (safeHref) {
      segments.push({ kind: 'link', value: rawUrl, href: safeHref })
      pushTextSegment(segments, trailing)
    } else {
      pushTextSegment(segments, match[0])
    }

    lastIndex = start + match[0].length
  }

  if (lastIndex < body.length) {
    pushTextSegment(segments, body.slice(lastIndex))
  }

  return segments
}
