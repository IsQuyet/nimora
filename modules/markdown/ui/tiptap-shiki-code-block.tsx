'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import CodeBlock from '@tiptap/extension-code-block'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { CheckIcon, Code2Icon, CopyIcon, EyeIcon, Trash2Icon } from 'lucide-react'
import {
  resolveShikiLanguage,
  tokenizeMarkdownCode,
  type CodeHighlightToken,
} from '../highlighter'

const LazyMermaidDiagram = dynamic(
  () => import('./mermaid-diagram').then(module => module.MermaidDiagram),
  { ssr: false },
)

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
    if (rawLang.trim().toLowerCase() === 'mermaid') return false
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

function ShikiCodeBlockNodeView({ node, updateAttributes, deleteNode, editor }: NodeViewProps) {
  const rawLanguage = String(node.attrs.language ?? '')
  const rawMeta = String(node.attrs.meta ?? '')
  const isMermaid = rawLanguage.trim().toLowerCase() === 'mermaid'
  const [editingMermaid, setEditingMermaid] = useState(() => isMermaid && node.textContent.trim().length === 0)
  const [copied, setCopied] = useState(false)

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
    <NodeViewWrapper
      className={
        isMermaid && !editingMermaid
          ? 'not-prose my-5 overflow-hidden rounded-lg border border-border bg-background'
          : 'not-prose my-5 overflow-hidden rounded-lg bg-code text-code-foreground'
      }
    >
      <div
        contentEditable={false}
        className={
          isMermaid && !editingMermaid
            ? 'flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground'
            : 'flex items-center justify-between gap-2 border-b border-code-foreground/10 px-3 py-1.5 text-xs text-code-foreground/75'
        }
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
                className={
                  isMermaid && !editingMermaid
                    ? 'w-28 shrink-0 rounded border border-border/80 bg-background px-1.5 py-0.5 font-mono text-xs lowercase text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring'
                    : 'w-28 shrink-0 rounded border border-code-foreground/15 bg-code-foreground/5 px-1.5 py-0.5 font-mono text-xs lowercase text-code-foreground/90 outline-none placeholder:text-code-foreground/45 focus-visible:border-code-foreground/35 focus-visible:ring-1 focus-visible:ring-code-foreground/30'
                }
              />
              {!isMermaid && (
                <input
                  type="text"
                  aria-label="Code fence meta"
                  value={rawMeta}
                  placeholder='meta (e.g. title="app.ts")'
                  onChange={event => updateAttributes({ meta: event.target.value })}
                  className="min-w-0 flex-1 rounded bg-transparent px-1.5 py-0.5 font-mono text-xs text-code-foreground/70 outline-none placeholder:text-code-foreground/40 focus-visible:bg-code-foreground/10 focus-visible:text-code-foreground focus-visible:ring-1 focus-visible:ring-code-foreground/30"
                />
              )}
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
          {isMermaid && editor.isEditable && (
            <button
              type="button"
              onClick={() => setEditingMermaid(prev => !prev)}
              className={
                editingMermaid
                  ? 'inline-flex h-6 cursor-pointer items-center gap-1 rounded px-2 text-code-foreground/85 transition-colors hover:bg-code-foreground/10 hover:text-code-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-code-foreground/40'
                  : 'inline-flex h-6 cursor-pointer items-center gap-1 rounded px-2 text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'
              }
            >
              {editingMermaid ? <EyeIcon className="size-3.5" /> : <Code2Icon className="size-3.5" />}
              <span>{editingMermaid ? 'Preview' : 'Edit'}</span>
            </button>
          )}
          <button
            type="button"
            aria-label={copied ? 'Copied code' : 'Copy code'}
            onClick={() => void handleCopy()}
            className={
              isMermaid && !editingMermaid
                ? 'inline-flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'
                : 'inline-flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 text-code-foreground/75 transition-colors hover:bg-code-foreground/10 hover:text-code-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-code-foreground/40'
            }
          >
            {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          {editor.isEditable && (
            <button
              type="button"
              aria-label="Delete code block"
              title="Delete code block"
              onClick={() => deleteNode()}
              className={
                isMermaid && !editingMermaid
                  ? 'inline-flex size-6 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'
                  : 'inline-flex size-6 cursor-pointer items-center justify-center rounded text-code-foreground/65 transition-colors hover:bg-destructive/20 hover:text-destructive focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-code-foreground/40'
              }
            >
              <Trash2Icon className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {isMermaid && !editingMermaid && node.textContent.trim() && (
        <div
          contentEditable={false}
          onDoubleClick={() => {
            if (editor.isEditable) setEditingMermaid(true)
          }}
          className="cursor-pointer overflow-hidden [&>figure]:my-0 [&>figure]:border-0"
        >
          <LazyMermaidDiagram
            source={node.textContent.trim()}
            fallback={
              <pre className="overflow-x-auto bg-code p-4 font-mono text-sm text-code-foreground">
                <code>{node.textContent.trim()}</code>
              </pre>
            }
          />
        </div>
      )}

      <pre
        data-language={rawLanguage || undefined}
        className={
          isMermaid && !editingMermaid && node.textContent.trim()
            ? 'sr-only'
            : 'overflow-x-auto p-4 font-mono text-sm leading-relaxed'
        }
      >
        <NodeViewContent as="div" className="font-mono text-sm whitespace-pre" />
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
