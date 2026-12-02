export type MermaidSvgPair = {
  light: string
  dark: string
}

export type MermaidSvgMap = Record<string, MermaidSvgPair>

const MAX_MERMAID_SVG_CHARS = 512 * 1024

export function normalizeMermaidSource(source: string): string {
  return source.replace(/\r\n?/g, '\n').trim()
}

/**
 * 纯 JS 确定性 128-bit 哈希（四通道 32-bit FNV-1a 拼接为 32 位十六进制），
 * 在浏览器、Node.js 与 Edge 环境下同步生成完全一致的 Mermaid 源码指纹。
 */
export function hashMermaidSource(source: string): string {
  const normalized = normalizeMermaidSource(source)
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b1
  let h3 = 0x85ebca77
  let h4 = 0xc2b2ae3d

  for (let index = 0; index < normalized.length; index += 1) {
    const code = normalized.charCodeAt(index)
    h1 = Math.imul(h1 ^ code, 0x01000193)
    h2 = Math.imul(h2 ^ (code + index + 1), 0x01000193)
    h3 = Math.imul(h3 ^ (code ^ (index * 31)), 0x01000193)
    h4 = Math.imul(h4 ^ ((code << 7) ^ index), 0x01000193)
  }

  return [h1, h2, h3, h4]
    .map(part => (part >>> 0).toString(16).padStart(8, '0'))
    .join('')
}

/** 提取 Markdown 正文中所有 ```mermaid / ~~~mermaid 代码块（已规范化去重）。 */
export function extractMermaidBlocks(markdown: string): string[] {
  const normalized = markdown.replace(/\r\n?/g, '\n')
  const lines = normalized.split('\n')
  const seen = new Set<string>()
  const blocks: string[] = []

  let activeFenceChar: '`' | '~' | null = null
  let activeFenceLength = 0
  let isMermaidFence = false
  let buffer: string[] = []

  for (const line of lines) {
    if (!activeFenceChar) {
      const openMatch = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*([^\s`~]*)/.exec(line)
      if (openMatch) {
        activeFenceChar = openMatch[1][0] as '`' | '~'
        activeFenceLength = openMatch[1].length
        isMermaidFence = openMatch[2].trim().toLowerCase() === 'mermaid'
        buffer = []
      }
      continue
    }

    const closePattern = activeFenceChar === '`'
      ? new RegExp(`^[ \\t]{0,3}\`{${activeFenceLength},}[ \\t]*$`)
      : new RegExp(`^[ \\t]{0,3}~{${activeFenceLength},}[ \\t]*$`)
    if (closePattern.test(line)) {
      if (isMermaidFence) {
        const block = normalizeMermaidSource(buffer.join('\n'))
        if (block && !seen.has(block)) {
          seen.add(block)
          blocks.push(block)
        }
      }
      activeFenceChar = null
      activeFenceLength = 0
      isMermaidFence = false
      buffer = []
      continue
    }

    if (isMermaidFence) {
      buffer.push(line)
    }
  }

  return blocks
}

const FORBIDDEN_TAG_NAMES =
  'script|foreignObject|iframe|object|embed|link|meta|base|audio|video|canvas|form|input|button|textarea|select|animate|animateMotion|animateTransform|set'
const FORBIDDEN_TAG_PAIR_PATTERN = new RegExp(
  `<\\s*(${FORBIDDEN_TAG_NAMES})(?=[\\s/>])[^>]*>[\\s\\S]*?<\\s*\\/\\s*\\1\\s*>`,
  'gi',
)
const FORBIDDEN_TAG_SELF_PATTERN = new RegExp(
  `<\\s*\\/?\\s*(${FORBIDDEN_TAG_NAMES})(?=[\\s/>])[^>]*\\/?>`,
  'gi',
)
const INLINE_EVENT_ATTR_PATTERN = /[\s/]+on[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi
const DANGEROUS_URI_ATTR_PATTERN =
  /[\s/]+(?:xlink:)?(?:href|src)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi
const DANGEROUS_CSS_PATTERN = /expression\s*\(|@import\b|javascript\s*:|vbscript\s*:|url\s*\(\s*["']?\s*(?:https?:|\/\/|data:|javascript:)/gi

function decodeEntitiesForInspection(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16)
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(Math.min(code, 0x10ffff)) : ''
    })
    .replace(/&#(\d+);?/g, (_, dec) => {
      const code = Number.parseInt(dec, 10)
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(Math.min(code, 0x10ffff)) : ''
    })
    .replace(/[\u0000-\u001f\u007f]+/g, '')
}

function stripDangerousCssInStyleTags(svg: string): string {
  return svg.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (full, css: string) => {
    const cleaned = css
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\\([0-9a-f]{1,6})\s?/gi, (_, hex) => {
        const code = Number.parseInt(hex, 16)
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(Math.min(code, 0x10ffff)) : ''
      })
    if (DANGEROUS_CSS_PATTERN.test(cleaned)) {
      return ''
    }
    return full
  })
}

/**
 * 严格清洗预渲染的 Mermaid SVG 字符串，用于服务端入库与公开阅读页静态输出：
 * - 校验必须为单一 `<svg ...>...</svg>` 根节点且不超过体积上限；
 * - 循环剥离 `<script>`、`<foreignObject>`、`<iframe>`、SMIL 动画等危险标签，
 *   剥离空白或斜杠分隔的 `on*` 事件属性与外链/脚本 URI 属性，并拦截实体编码与 CSS `@import`/外链 `url()` 绕过；
 * - 确保携带 `xmlns="http://www.w3.org/2000/svg"` 以便通过 `<img src="data:image/svg+xml,...">` 在浏览器无脚本沙箱中渲染。
 */
export function sanitizeMermaidSvg(raw: string): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > MAX_MERMAID_SVG_CHARS) return null

  const start = trimmed.search(/<svg[\s>]/i)
  const end = trimmed.toLowerCase().lastIndexOf('</svg>')
  if (start < 0 || end < 0 || end <= start) return null

  let svg = trimmed.slice(start, end + '</svg>'.length)

  // 循环剥离直至不动点，杜绝嵌套重组绕过（如 `<scr<script>ipt>`）
  for (let pass = 0; pass < 5; pass += 1) {
    const next = svg
      .replace(FORBIDDEN_TAG_PAIR_PATTERN, '')
      .replace(FORBIDDEN_TAG_SELF_PATTERN, '')
      .replace(INLINE_EVENT_ATTR_PATTERN, '')
      .replace(DANGEROUS_URI_ATTR_PATTERN, match => {
        const decoded = decodeEntitiesForInspection(match).toLowerCase()
        return /(?:javascript:|vbscript:|data:|https?:|\/\/)/i.test(decoded) ? '' : match
      })
    if (next === svg) break
    svg = next
  }

  svg = stripDangerousCssInStyleTags(svg).replace(DANGEROUS_CSS_PATTERN, '')

  if (!/^<svg[\s>]/i.test(svg) || !/<\/svg>$/i.test(svg)) return null

  const inspected = decodeEntitiesForInspection(svg)
  if (new RegExp(`<\\s*(?:${FORBIDDEN_TAG_NAMES})(?=[\\s/>])`, 'i').test(inspected)) return null
  if (/[\s/]on[a-z0-9_-]*\s*=/i.test(inspected)) return null
  if (/(?:javascript|vbscript)\s*:/i.test(inspected)) return null

  if (!/\bxmlns\s*=/i.test(svg.slice(0, svg.indexOf('>') + 1))) {
    svg = svg.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"')
  }

  return svg
}

/**
 * 将已消毒的 SVG 转为 `data:image/svg+xml` URI，配合 `<img>` 在浏览器强制无脚本、无外联、无宿主 CSS 污染沙箱中展示。
 */
export function toMermaidSvgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
