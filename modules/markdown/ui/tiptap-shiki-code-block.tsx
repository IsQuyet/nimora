'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { useTheme } from 'next-themes'
import CodeBlock from '@tiptap/extension-code-block'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { CheckIcon, Code2Icon, CopyIcon, EyeIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  resolveShikiLanguage,
  tokenizeMarkdownCode,
  type CodeHighlightToken,
} from '../highlighter'
import { hashMermaidSource, toMermaidSvgDataUri, type MermaidSvgMap } from '../mermaid-static'

const MermaidSvgCacheContext = createContext<MermaidSvgMap | undefined>(undefined)

/** 向编辑器内的 Mermaid 代码块透传已预渲染的静态 SVG 缓存，切入就地编辑首帧即刻展示图表，零异步重绘跳高。 */
export function MermaidSvgCacheProvider({
  value,
  children,
}: {
  value?: MermaidSvgMap
  children: ReactNode
}) {
  return <MermaidSvgCacheContext.Provider value={value}>{children}</MermaidSvgCacheContext.Provider>
}

const LazyMermaidDiagram = dynamic(
  () => import('./mermaid-diagram').then(module => module.MermaidDiagram),
  { ssr: false },
)

type CodeBlockPreviewRenderer = (source: string, fallback: ReactNode) => ReactNode

/**
 * 可视化预览能力注册表：任何语言只要在此登记渲染器，代码块壳层就会自动挂载
 * 统一的 `Preview / Edit` 切换按钮，并在预览区渲染结果，而无需在壳层中特判语言。
 */
const CODE_BLOCK_PREVIEWERS: Record<string, CodeBlockPreviewRenderer> = {
  mermaid: (source, fallback) => <LazyMermaidDiagram source={source} embedded fallback={fallback} />,
}

function getCodeBlockPreviewer(rawLanguage: string): CodeBlockPreviewRenderer | null {
  return CODE_BLOCK_PREVIEWERS[rawLanguage.trim().toLowerCase()] ?? null
}

const MAX_HIGHLIGHT_CHARS = 20_000
const MAX_HIGHLIGHT_LINES = 400
const HIGHLIGHT_DEBOUNCE_MS = 100
const MAX_CACHE_ENTRIES = 200

const shikiPluginKey = new PluginKey<DecorationSet>('tiptapShikiCodeHighlight')
const tokenCache = new Map<string, CodeHighlightToken[] | null>()
const pendingRequests = new Map<string, Promise<void>>()

const COMMON_CODE_LANGUAGES = [
  'typescript',
  'javascript',
  'tsx',
  'jsx',
  'python',
  'bash',
  'json',
  'yaml',
  'sql',
  'rust',
  'go',
  'css',
  'html',
  'markdown',
  'mermaid',
  'diff',
] as const

function setCachedTokens(key: string, value: CodeHighlightToken[] | null) {
  if (tokenCache.has(key)) tokenCache.delete(key)
  tokenCache.set(key, value)
  if (tokenCache.size > MAX_CACHE_ENTRIES) {
    const oldest = tokenCache.keys().next().value
    if (oldest !== undefined) tokenCache.delete(oldest)
  }
}

function cacheKeyFor(code: string, rawLanguage: string): string | null {
  const resolved = resolveShikiLanguage(rawLanguage)
  if (!resolved) return null
  if (code.length > MAX_HIGHLIGHT_CHARS) return null
  if (code.split('\n').length > MAX_HIGHLIGHT_LINES) return null
  return `${resolved}\0${code}`
}

function buildDecorationsFromCache(
  state: EditorState,
  nodeTypeName: string,
): { decorations: DecorationSet; uncached: Array<{ code: string; language: string; key: string }> } {
  const decorations: Decoration[] = []
  const uncached: Array<{ code: string; language: string; key: string }> = []
  const seenMissing = new Set<string>()

  state.doc.descendants((node, pos) => {
    if (node.type.name !== nodeTypeName) return true
    const rawLang = String(node.attrs.language ?? '')
    const code = node.textContent
    if (!code) return false

    const key = cacheKeyFor(code, rawLang)
    if (!key) return false

    if (tokenCache.has(key)) {
      const tokens = tokenCache.get(key)
      if (tokens) {
        const base = pos + 1
        for (const token of tokens) {
          const from = base + token.start
          const to = base + token.end
          if (to <= pos + node.nodeSize - 1) {
            decorations.push(Decoration.inline(from, to, { style: `color:${token.color}` }))
          }
        }
      }
    } else if (!seenMissing.has(key)) {
      seenMissing.add(key)
      uncached.push({ code, language: rawLang, key })
    }
    return false
  })

  return { decorations: DecorationSet.create(state.doc, decorations), uncached }
}

function extractFencedCodeBlocks(markdown: string): Array<{ language: string; code: string }> {
  const blocks: Array<{ language: string; code: string }> = []
  const lines = markdown.split(/\r?\n/)
  let activeFenceChar: '`' | '~' | null = null
  let activeFenceLen = 0
  let activeLang = ''
  let buffer: string[] = []

  for (const line of lines) {
    if (!activeFenceChar) {
      const open = /^[ \t]{0,3}(`{3,}|~{3,})([^\r\n]*)$/.exec(line)
      if (!open) continue
      activeFenceChar = open[1][0] as '`' | '~'
      activeFenceLen = open[1].length
      activeLang = splitCodeFenceInfo(open[2]).language ?? ''
      buffer = []
      continue
    }

    const closePattern =
      activeFenceChar === '`'
        ? new RegExp(`^[ \\t]{0,3}\`{${activeFenceLen},}[ \\t]*$`)
        : new RegExp(`^[ \\t]{0,3}~{${activeFenceLen},}[ \\t]*$`)
    if (closePattern.test(line)) {
      const code = buffer.join('\n')
      if (code && activeLang) {
        blocks.push({ language: activeLang, code })
      }
      activeFenceChar = null
      activeFenceLen = 0
      activeLang = ''
      buffer = []
      continue
    }
    buffer.push(line)
  }

  return blocks
}

/** 在就地编辑挂载前预热文章围栏代码块的 Shiki 分词缓存，避免首帧纯色代码再闪变着色。 */
export async function warmShikiCodeBlocks(markdown: string): Promise<void> {
  const blocks = extractFencedCodeBlocks(markdown)
  if (blocks.length === 0) return

  const tasks: Array<Promise<void>> = []
  const seen = new Set<string>()
  for (const block of blocks) {
    const key = cacheKeyFor(block.code, block.language)
    if (!key || tokenCache.has(key) || seen.has(key)) continue
    seen.add(key)

    const inflight = pendingRequests.get(key)
    if (inflight) {
      tasks.push(inflight)
      continue
    }
    const task = tokenizeMarkdownCode(block.code, block.language)
      .then(tokens => {
        setCachedTokens(key, tokens)
      })
      .catch(() => {
        setCachedTokens(key, null)
      })
      .finally(() => {
        pendingRequests.delete(key)
      })
    pendingRequests.set(key, task)
    tasks.push(task)
  }

  if (tasks.length > 0) {
    await Promise.all(tasks)
  }
}

function ShikiCodeBlockNodeView({ node, updateAttributes, deleteNode, editor }: NodeViewProps) {
  const { resolvedTheme } = useTheme()
  const mermaidSvgs = useContext(MermaidSvgCacheContext)
  const rawLanguage = String(node.attrs.language ?? '')
  const rawMeta = String(node.attrs.meta ?? '')
  const normalizedLang = rawLanguage.trim().toLowerCase()
  const previewer = getCodeBlockPreviewer(rawLanguage)
  const trimmedCode = node.textContent.trim()
  const [preferPreview, setPreferPreview] = useState(() => Boolean(previewer && trimmedCode.length > 0))
  const [copied, setCopied] = useState(false)

  const isPreviewing = Boolean(previewer && preferPreview && trimmedCode.length > 0)
  const cachedMermaidPair =
    isPreviewing && normalizedLang === 'mermaid' && mermaidSvgs
      ? mermaidSvgs[hashMermaidSource(trimmedCode)]
      : undefined
  const cachedMermaidSvg = cachedMermaidPair
    ? resolvedTheme === 'dark'
      ? cachedMermaidPair.dark
      : cachedMermaidPair.light
    : null

  async function handleCopy() {
    const code = node.textContent
    if (!code || !navigator.clipboard?.writeText) return
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // 剪贴板不可用时保持静默。
    }
  }

  return (
    <NodeViewWrapper className="not-prose my-5 overflow-hidden rounded-lg bg-code text-code-foreground">
      <div
        contentEditable={false}
        className="flex items-center justify-between gap-2 border-b border-code-foreground/10 px-4 py-1.5 text-xs text-code-foreground/75"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {editor.isEditable ? (
            <>
              <input
                type="text"
                aria-label="Code language"
                list="nimora-code-languages"
                value={rawLanguage}
                placeholder="text"
                onChange={event => updateAttributes({ language: event.target.value })}
                className="w-28 shrink-0 rounded border border-code-foreground/15 bg-code-foreground/5 px-1.5 py-0.5 font-mono text-xs lowercase text-code-foreground/90 outline-none placeholder:text-code-foreground/45 focus-visible:border-code-foreground/35 focus-visible:ring-1 focus-visible:ring-code-foreground/30"
              />
              <input
                type="text"
                aria-label="Code fence meta"
                value={rawMeta}
                placeholder='meta (e.g. title="app.ts")'
                onChange={event => updateAttributes({ meta: event.target.value })}
                className="min-w-0 flex-1 rounded bg-transparent px-1.5 py-0.5 font-mono text-xs text-code-foreground/70 outline-none placeholder:text-code-foreground/40 focus-visible:bg-code-foreground/10 focus-visible:text-code-foreground focus-visible:ring-1 focus-visible:ring-code-foreground/30"
              />
            </>
          ) : (
            <span className="truncate font-mono text-xs select-none">
              <span className="lowercase">{rawLanguage || 'code'}</span>
              {rawMeta ? <span className="ml-2 text-code-foreground/60">{rawMeta}</span> : null}
            </span>
          )}
          <datalist id="nimora-code-languages">
            {COMMON_CODE_LANGUAGES.map(lang => (
              <option key={lang} value={lang} />
            ))}
          </datalist>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {previewer && editor.isEditable && (
            <Button
              type="button"
              variant="quiet"
              size="sm"
              onClick={() => setPreferPreview(prev => !prev)}
              className="h-7 gap-1 px-2 text-xs text-code-foreground/85 hover:bg-code-foreground/10 hover:text-code-foreground [&_svg:not([class*='size-'])]:size-3.5"
            >
              {isPreviewing ? <Code2Icon aria-hidden="true" /> : <EyeIcon aria-hidden="true" />}
              <span>{isPreviewing ? 'Edit' : 'Preview'}</span>
            </Button>
          )}
          <Button
            type="button"
            variant="quiet"
            size="sm"
            aria-label={copied ? 'Copied code' : 'Copy code'}
            onClick={() => void handleCopy()}
            className="h-7 gap-1 px-2 text-xs text-code-foreground/75 hover:bg-code-foreground/10 hover:text-code-foreground [&_svg:not([class*='size-'])]:size-3.5"
          >
            {copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </Button>
          {editor.isEditable && (
            <Button
              type="button"
              variant="quiet"
              size="icon-sm"
              aria-label="Delete code block"
              title="Delete code block"
              onClick={() => deleteNode()}
              className="size-7 text-code-foreground/65 hover:bg-destructive/20 hover:text-destructive [&_svg:not([class*='size-'])]:size-3.5"
            >
              <Trash2Icon aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {isPreviewing && previewer && (
        <div
          contentEditable={false}
          onDoubleClick={() => {
            if (editor.isEditable) setPreferPreview(false)
          }}
          className="cursor-pointer overflow-hidden"
        >
          {cachedMermaidSvg ? (
            <figure
              aria-label="Mermaid diagram"
              className="overflow-x-auto rounded-b-lg border-x border-b border-border bg-background p-4 text-foreground"
            >
              <img
                src={toMermaidSvgDataUri(cachedMermaidSvg)}
                alt="Mermaid diagram"
                className="mx-auto h-auto max-w-full"
              />
            </figure>
          ) : (
            previewer(
              trimmedCode,
              <pre className="overflow-x-auto bg-code px-4 py-3 font-mono text-sm leading-6 text-code-foreground">
                <code>{trimmedCode}</code>
              </pre>,
            )
          )}
        </div>
      )}

      <pre
        data-language={rawLanguage || undefined}
        className={
          isPreviewing
            ? 'sr-only'
            : 'overflow-x-auto px-4 py-3 font-mono text-sm leading-6'
        }
      >
        <NodeViewContent as="div" className="font-mono text-sm leading-6 whitespace-pre" />
      </pre>
    </NodeViewWrapper>
  )
}

function splitCodeFenceInfo(rawLang: unknown): { language: string | null; meta: string } {
  const info = typeof rawLang === 'string' ? rawLang.trim() : ''
  if (!info) return { language: null, meta: '' }
  const match = /^([^\s]+)(?:\s+([\s\S]+))?$/.exec(info)
  if (!match) return { language: info, meta: '' }
  return {
    language: match[1] || null,
    meta: (match[2] ?? '').trim(),
  }
}

function chooseBacktickFence(code: string): string {
  const matches = code.match(/`{3,}/g)
  if (!matches) return '```'
  const longest = matches.reduce((max, item) => Math.max(max, item.length), 3)
  return '`'.repeat(longest + 1)
}

/**
 * 复用全站统一的 Shiki（tokyo-night + 纯 JS 引擎）代码块，同时支持 Mermaid 围栏的可视化切换，
 * 并完整保留围栏 `meta` 字符串（如 `title="auth.ts" {1,3}`），往返序列化零丢失。
 */
export const TiptapShikiCodeBlock = CodeBlock.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      meta: {
        default: '',
        parseHTML: element => element.getAttribute('data-meta') ?? '',
        renderHTML: attributes => (attributes.meta ? { 'data-meta': String(attributes.meta) } : {}),
      },
    }
  },

  parseMarkdown(token, helpers) {
    const { language, meta } = splitCodeFenceInfo(token.lang)
    const text = typeof token.text === 'string' ? token.text : ''
    return {
      type: this.name,
      attrs: { language, meta },
      content: text ? [helpers.createTextNode(text)] : [],
    }
  },

  renderMarkdown(node, helpers) {
    const language = typeof node.attrs?.language === 'string' ? node.attrs.language.trim() : ''
    const meta = typeof node.attrs?.meta === 'string' ? node.attrs.meta.trim() : ''
    const info = [language, meta].filter(Boolean).join(' ')
    const code = helpers.renderChildren(node.content ?? [], '')
    const fence = chooseBacktickFence(code)
    return `${fence}${info}\n${code}\n${fence}`
  },

  addNodeView() {
    return ReactNodeViewRenderer(ShikiCodeBlockNodeView)
  },

  addProseMirrorPlugins() {
    const parentPlugins = this.parent?.() ?? []
    const nodeTypeName = this.name
    let timer: ReturnType<typeof setTimeout> | null = null

    const shikiPlugin = new Plugin<DecorationSet>({
      key: shikiPluginKey,
      state: {
        init: (_, state) => buildDecorationsFromCache(state, nodeTypeName).decorations,
        apply: (tr, oldSet, _oldState, newState) => {
          if (tr.docChanged || tr.getMeta(shikiPluginKey)) {
            return buildDecorationsFromCache(newState, nodeTypeName).decorations
          }
          return oldSet
        },
      },
      view: view => {
        const scheduleMissing = (delay: number) => {
          const { uncached } = buildDecorationsFromCache(view.state, nodeTypeName)
          if (uncached.length === 0) return
          if (timer) clearTimeout(timer)
          timer = setTimeout(() => {
            void Promise.all(
              uncached.map(entry => {
                const inflight = pendingRequests.get(entry.key)
                if (inflight) return inflight
                const task = tokenizeMarkdownCode(entry.code, entry.language)
                  .then(tokens => {
                    setCachedTokens(entry.key, tokens)
                  })
                  .catch(() => {
                    setCachedTokens(entry.key, null)
                  })
                  .finally(() => {
                    pendingRequests.delete(entry.key)
                  })
                pendingRequests.set(entry.key, task)
                return task
              }),
            ).then(() => {
              if (!view.isDestroyed) {
                view.dispatch(
                  view.state.tr.setMeta(shikiPluginKey, { refreshed: true }).setMeta('addToHistory', false),
                )
              }
            })
          }, delay)
        }

        scheduleMissing(0)
        return {
          update(updatedView, prevState) {
            if (updatedView.state.doc !== prevState.doc) {
              scheduleMissing(HIGHLIGHT_DEBOUNCE_MS)
            }
          },
          destroy() {
            if (timer) clearTimeout(timer)
          },
        }
      },
      props: {
        decorations(state) {
          return shikiPluginKey.getState(state)
        },
      },
    })

    return [...parentPlugins, shikiPlugin]
  },
})
