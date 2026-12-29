'use client'

import { useContext, useEffect, useState } from 'react'
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import {
  CornerUpLeftIcon,
  Trash2Icon,
} from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select'
import { FootnoteBody, FootnoteLink } from './footnote'
import { footnoteFor, documentNodes, type FootnoteRefEditHandler } from '../document'
import { EditorMode } from './editor-context'
import { ALERT_TITLES } from '../alerts'
import { assignHeadingIds } from '../heading-slugs'

import { ALERT_KINDS, AlertTitle, alertKind } from './alert-title'

function GithubAlertNodeView({ node, updateAttributes, deleteNode, getPos, editor }: NodeViewProps) {
  const editable = useContext(EditorMode)
  const alertType = alertKind(node.attrs.alertType)

  function handleUnwrap() {
    const pos = typeof getPos === 'function' ? getPos() : undefined
    if (typeof pos !== 'number') return
    const { state, view } = editor
    const target = state.doc.nodeAt(pos)
    if (!target || target.type.name !== 'githubAlert') return
    const tr = state.tr.replaceWith(pos, pos + target.nodeSize, target.content)
    view.dispatch(tr.scrollIntoView())
    view.focus()
  }

  return (
    <NodeViewWrapper
      role="note"
      className={`markdown-alert markdown-alert-${alertType}`}
    >
      <AlertTitle kind={alertType}
        select={editable && (
            <Select
              value={alertType}
              onValueChange={nextValue => updateAttributes({ alertType: nextValue })}
            >
              <SelectTrigger
                size="sm"
                aria-label="Alert type"
                className="absolute left-0 w-[calc(100%+1.25rem)] justify-end border-0 bg-transparent p-0 shadow-none focus-visible:ring-1 data-[size=sm]:h-full dark:bg-transparent"
              />
              <SelectContent>
                {ALERT_KINDS.map(kind => (
                  <SelectItem key={kind} value={kind}>
                    {ALERT_TITLES[kind]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
        )}
        actions={editable && (
          <div className="absolute right-0 flex h-5 items-center gap-0.5">
            <button
              type="button"
              aria-label="Turn callout into paragraph"
              title="Turn into paragraph"
              onClick={handleUnwrap}
              className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <CornerUpLeftIcon className="size-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Delete callout"
              title="Delete callout"
              onClick={() => deleteNode()}
              className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <Trash2Icon className="size-3" aria-hidden="true" />
            </button>
          </div>
        )}
      />
      <NodeViewContent className="[&_p:first-child]:mt-0 [&_p:last-child]:mb-0" />
    </NodeViewWrapper>
  )
}

function useFootnote(editor: NodeViewProps['editor'], identifier: string) {
  const [doc, setDoc] = useState(editor.state.doc)
  useEffect(() => {
    const sync = () => setDoc(editor.state.doc)
    sync()
    editor.on('transaction', sync)
    return () => { editor.off('transaction', sync) }
  }, [editor])
  return footnoteFor(doc, identifier)
}

function FootnoteRefNodeView({ node, getPos, editor, extension }: NodeViewProps) {
  const identifier = String(node.attrs.identifier ?? '1')
  const { number, references } = useFootnote(editor, identifier)
  const editable = useContext(EditorMode)
  const onEdit = (extension.options as { onEdit?: FootnoteRefEditHandler }).onEdit

  return (
    <NodeViewWrapper
      as="sup"
      data-footnote-ref=""
      data-identifier={identifier}
      className="inline"
    >
      <FootnoteLink
        identifier={identifier}
        number={number}
        index={references.indexOf(node)}
        onClick={editable ? event => {
          if (!editor.isEditable) return
          event.preventDefault()
          event.stopPropagation()
          const pos = typeof getPos === 'function' ? getPos() : undefined
          if (typeof pos === 'number') {
            onEdit?.({ pos, identifier, anchor: event.currentTarget })
          }
        } : undefined}
      />
    </NodeViewWrapper>
  )
}

function FootnoteDefinitionNodeView({ node, updateAttributes, deleteNode, editor }: NodeViewProps) {
  const editable = useContext(EditorMode)
  const identifier = String(node.attrs.identifier ?? '1')
  const { number, references } = useFootnote(editor, identifier)

  return (
    <NodeViewWrapper data-identifier={identifier} className="group/fn relative">
      <FootnoteBody identifier={identifier} number={number} count={references.length}>
        <NodeViewContent />
      </FootnoteBody>
      {editable && (
        <span
          contentEditable={false}
          className="pointer-events-none absolute right-0 bottom-full z-10 inline-flex items-center gap-1 rounded-md bg-popover text-popover-foreground opacity-0 shadow-sm transition-opacity focus-within:pointer-events-auto focus-within:opacity-100 group-hover/fn:pointer-events-auto group-hover/fn:opacity-100"
        >
          <span className="inline-flex items-center font-mono text-xs text-muted-foreground/80">
            [^
            <input
              type="text"
              aria-label="Footnote identifier"
              value={identifier}
              onChange={event => updateAttributes({ identifier: event.target.value.replace(/[^a-zA-Z0-9_-]/g, '') || '1' })}
              className="w-10 bg-transparent text-center font-mono text-xs text-foreground outline-none focus-visible:underline"
            />
            ]
          </span>
          <button
            type="button"
            aria-label="Delete footnote"
            title="Delete footnote"
            onClick={() => deleteNode()}
            className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <Trash2Icon className="size-3" aria-hidden="true" />
          </button>
        </span>
      )}
    </NodeViewWrapper>
  )
}

export const GithubAlert = documentNodes.alert.extend({
  addNodeView: () => ReactNodeViewRenderer(GithubAlertNodeView),
})

export const FootnoteRef = documentNodes.reference.extend({
  addNodeView: () => ReactNodeViewRenderer(FootnoteRefNodeView, { as: 'span', className: 'inline' }),
})

export const FootnoteDefinition = documentNodes.definition.extend({
  addNodeView: () => ReactNodeViewRenderer(FootnoteDefinitionNodeView),
})

export { isAllowedImageSrc } from '../document'
export const imageAnchorPluginKey = new PluginKey<Map<string, number>>('imageAnchorTracking')

export const AnchoredImage = documentNodes.image.extend({
  addProseMirrorPlugins() {
    const parentPlugins = this.parent?.() ?? []
    const anchorPlugin = new Plugin<Map<string, number>>({
      key: imageAnchorPluginKey,
      state: {
        init: () => new Map(),
        apply: (tr, prev) => {
          const action = tr.getMeta(imageAnchorPluginKey) as
            | { type: 'set'; key: string; pos: number }
            | { type: 'delete'; key: string }
            | { type: 'clear' }
            | undefined
          if (action?.type === 'clear') return new Map()
          const next = new Map<string, number>()
          for (const [key, pos] of prev) {
            next.set(key, tr.mapping.map(pos))
          }
          if (action?.type === 'set') next.set(action.key, action.pos)
          if (action?.type === 'delete') next.delete(action.key)
          return next
        },
      },
      props: {
        decorations(state) {
          const map = imageAnchorPluginKey.getState(state)
          if (!map || map.size === 0) return DecorationSet.empty
          const decos: Decoration[] = []
          for (const pos of map.values()) {
            decos.push(Decoration.widget(pos, () => {
              const marker = document.createElement('span')
              marker.className = 'inline-block h-3 w-0.5 animate-pulse bg-foreground/60 align-middle'
              marker.setAttribute('aria-hidden', 'true')
              return marker
            }))
          }
          return DecorationSet.create(state.doc, decos)
        },
      },
    })
    return [...parentPlugins, anchorPlugin]
  },
})

const headingAnchorIdsPluginKey = new PluginKey<DecorationSet>('headingAnchorIds')

function buildHeadingAnchorDecorations(doc: Parameters<typeof DecorationSet.create>[0]): DecorationSet {
  const entries: Array<{ pos: number; nodeSize: number; depth: number; text: string }> = []
  doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      const level = node.attrs.level
      if (level >= 1 && level <= 6) {
        const text = node.textContent.trim()
        if (text) {
          entries.push({ pos, nodeSize: node.nodeSize, depth: level, text })
        }
      }
      return false
    }
    return undefined
  })

  if (entries.length === 0) return DecorationSet.empty

  const ids = assignHeadingIds(entries)
  const decorations: Decoration[] = []
  entries.forEach((entry, index) => {
    const id = ids[index]
    if (id) {
      decorations.push(Decoration.node(entry.pos, entry.pos + entry.nodeSize, { id }))
      decorations.push(Decoration.widget(entry.pos + entry.nodeSize - 1, () => {
        const link = document.createElement('a')
        link.className = 'markdown-heading-anchor not-prose'
        link.setAttribute('aria-label', 'Link to this section')
        link.href = '#' + id
        link.textContent = '#'
        return link
      }, { key: 'anchor-' + id, side: 1 }))
    }
  })

  return decorations.length > 0 ? DecorationSet.create(doc, decorations) : DecorationSet.empty
}

/**
 * 为编辑器中的各级标题节点实时挂载与目录提取一致的 DOM id 与定位锚点，
 * 使目录跳转、滚动高亮与吸顶章节栏保持同步（不污染 Markdown 源码）。
 */
export const HeadingAnchorIds = Extension.create({
  name: 'headingAnchorIds',

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: headingAnchorIdsPluginKey,
        state: {
          init: (_config, state) => buildHeadingAnchorDecorations(state.doc),
          apply: (tr, prev) => (tr.docChanged ? buildHeadingAnchorDecorations(tr.doc) : prev),
        },
        props: {
          decorations(state) {
            return headingAnchorIdsPluginKey.getState(state) ?? DecorationSet.empty
          },
        },
      }),
    ]
  },
})
