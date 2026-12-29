'use client'

import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { MarkdownCodeBlock, splitCodeFenceInfo } from '../code-fence'
import { FenceNodeView } from './fence-node-view'
import {
  resolveShikiLanguage,
  tokenizeMarkdownCode,
  type CodeHighlightToken,
} from '../highlighter'

const MAX_HIGHLIGHT_CHARS = 20_000
const MAX_HIGHLIGHT_LINES = 400
const HIGHLIGHT_DEBOUNCE_MS = 100
const MAX_CACHE_ENTRIES = 200

const shikiPluginKey = new PluginKey<DecorationSet>('tiptapShikiCodeHighlight')
const tokenCache = new Map<string, CodeHighlightToken[] | null>()
const pendingRequests = new Map<string, Promise<void>>()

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

export const TiptapShikiCodeBlock = MarkdownCodeBlock.extend({
  addNodeView() {
    return ReactNodeViewRenderer(FenceNodeView)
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
