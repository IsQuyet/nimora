'use client'

import { Extension, type Editor } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { computeBlockGutterMarks, type MarkdownBlock } from '@/lib/text-diff'
import { parseSemanticMarkdownBlocks } from '../semantic-diff'

export type DiffGutterMeta = {
  baseline?: string | null
  enabled?: boolean
}

type DiffGutterPluginState = {
  enabled: boolean
  baseline: string | null
  baselineBlocks: readonly MarkdownBlock[] | null
  decorations: DecorationSet
}

export const diffGutterPluginKey = new PluginKey<DiffGutterPluginState>('tiptapDiffGutter')

function nodeKindToBlockKind(name: string): MarkdownBlock['kind'] {
  if (name === 'heading') return 'heading'
  if (name === 'codeBlock' || name === 'mermaid') return 'code'
  if (name === 'blockquote' || name === 'githubAlert') return 'blockquote'
  if (name === 'bulletList' || name === 'orderedList' || name === 'taskList') return 'list'
  if (name === 'table') return 'table'
  if (name === 'horizontalRule') return 'hr'
  return 'paragraph'
}

function canonicalizeProseMirrorJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeProseMirrorJson)
  if (!value || typeof value !== 'object') return value

  const record = value as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(record).sort()) {
    const entry = record[key]
    if (entry === undefined || entry === null) continue
    if (key === 'attrs' && entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const cleanedAttrs: Record<string, unknown> = {}
      for (const attrKey of Object.keys(entry as Record<string, unknown>).sort()) {
        if (attrKey === 'id') continue
        const attrVal = (entry as Record<string, unknown>)[attrKey]
        if (attrVal === undefined || attrVal === null || attrVal === '') continue
        cleanedAttrs[attrKey] = attrVal
      }
      if (Object.keys(cleanedAttrs).length > 0) out.attrs = cleanedAttrs
      continue
    }
    out[key] = canonicalizeProseMirrorJson(entry)
  }
  return out
}

function extractDocBlocks(doc: ProseMirrorNode): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = []
  doc.forEach(child => {
    const canonical = JSON.stringify(canonicalizeProseMirrorJson(child.toJSON()))
    blocks.push({
      kind: nodeKindToBlockKind(child.type.name),
      level: child.type.name === 'heading' ? Number(child.attrs.level ?? 1) : undefined,
      raw: canonical,
      semanticKey: canonical,
      text: child.textContent,
    })
  })
  return blocks
}

function parseBaselineBlocks(editor: Editor, baseline: string | null): readonly MarkdownBlock[] | null {
  if (baseline === null) return null
  if (baseline.trim() === '') return []

  const markdownManager = (editor as unknown as { markdown?: { parse?: (source: string) => unknown } }).markdown
  if (markdownManager && typeof markdownManager.parse === 'function') {
    try {
      const json = markdownManager.parse(baseline)
      const doc = editor.schema.nodeFromJSON(json)
      return extractDocBlocks(doc)
    } catch {
      // Fall back to unified AST semantic block parsing if markdown manager rejects custom syntax.
    }
  }
  return parseSemanticMarkdownBlocks(baseline)
}

function createDeleteMarkerDom(deletedCount: number): HTMLElement {
  const el = document.createElement('span')
  el.className = 'nim-gutter-delete-line'
  el.setAttribute('data-diff-gutter', 'delete')
  el.setAttribute('data-diff-deleted-count', String(deletedCount))
  el.setAttribute('aria-hidden', 'true')
  return el
}

function buildDiffGutterDecorations(
  doc: ProseMirrorNode,
  enabled: boolean,
  baselineBlocks: readonly MarkdownBlock[] | null,
): DecorationSet {
  if (!enabled || baselineBlocks === null) return DecorationSet.empty

  // 空白新文档且未输入内容时，不给空占位段落打标记
  const currentBlocks = extractDocBlocks(doc)
  const isSingleEmptyParagraph =
    currentBlocks.length === 1 &&
    currentBlocks[0].kind === 'paragraph' &&
    currentBlocks[0].text.trim() === ''
  if (baselineBlocks.length === 0 && isSingleEmptyParagraph) {
    return DecorationSet.empty
  }

  const { blockKinds, deletedBeforeBlock } = computeBlockGutterMarks(baselineBlocks, currentBlocks)
  const decorations: Decoration[] = []

  doc.forEach((child, offset, index) => {
    const deletedHere = deletedBeforeBlock.get(index)
    if (deletedHere && deletedHere.length > 0) {
      decorations.push(
        Decoration.widget(offset, () => createDeleteMarkerDom(deletedHere.length), {
          side: -1,
          key: `diff-del-${index}-${deletedHere.length}`,
        }),
      )
    }

    const kind = blockKinds[index]
    if (kind === 'add' || kind === 'modify') {
      decorations.push(
        Decoration.node(offset, offset + child.nodeSize, {
          class: kind === 'add' ? 'nim-gutter-add' : 'nim-gutter-modify',
          'data-diff-gutter': kind,
        }),
      )
    }
  })

  const trailingDeleted = deletedBeforeBlock.get(currentBlocks.length)
  if (trailingDeleted && trailingDeleted.length > 0) {
    decorations.push(
      Decoration.widget(doc.content.size, () => createDeleteMarkerDom(trailingDeleted.length), {
        side: 1,
        key: `diff-del-end-${trailingDeleted.length}`,
      }),
    )
  }

  return decorations.length > 0 ? DecorationSet.create(doc, decorations) : DecorationSet.empty
}

export type TiptapDiffGutterOptions = {
  baseline?: string | null
  enabled?: boolean
}

/**
 * 在 TipTap 可视化编辑器左侧边缘高亮未保存/未发布块级改动（新增绿 / 修改黄 / 删除红）。
 * 基准文档由 TipTap 同源 Markdown 解析器一次性构造成 ProseMirror 块列表并缓存，避免符号写法差异造成误报。
 */
export const TiptapDiffGutter = Extension.create<TiptapDiffGutterOptions>({
  name: 'tiptapDiffGutter',

  addOptions() {
    return {
      baseline: null,
      enabled: true,
    }
  },

  addProseMirrorPlugins() {
    const editor = this.editor
    const initialBaseline = this.options.baseline ?? null
    const initialEnabled = this.options.enabled ?? true

    return [
      new Plugin<DiffGutterPluginState>({
        key: diffGutterPluginKey,
        state: {
          init: (_config, state) => {
            const baselineBlocks = parseBaselineBlocks(editor, initialBaseline)
            return {
              enabled: initialEnabled,
              baseline: initialBaseline,
              baselineBlocks,
              decorations: buildDiffGutterDecorations(state.doc, initialEnabled, baselineBlocks),
            }
          },
          apply: (tr, prev, _oldState, newState) => {
            const meta = tr.getMeta(diffGutterPluginKey) as DiffGutterMeta | undefined
            const enabled = meta?.enabled !== undefined ? meta.enabled : prev.enabled
            const baseline = meta?.baseline !== undefined ? meta.baseline : prev.baseline
            const baselineChanged = baseline !== prev.baseline || (baseline !== null && prev.baselineBlocks === null)

            if (!meta && !tr.docChanged) {
              return prev
            }

            const baselineBlocks = baselineChanged ? parseBaselineBlocks(editor, baseline) : prev.baselineBlocks
            return {
              enabled,
              baseline,
              baselineBlocks,
              decorations: buildDiffGutterDecorations(newState.doc, enabled, baselineBlocks),
            }
          },
        },
        props: {
          decorations(state) {
            return diffGutterPluginKey.getState(state)?.decorations ?? DecorationSet.empty
          },
        },
      }),
    ]
  },
})
