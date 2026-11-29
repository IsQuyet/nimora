'use client'

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import dynamic from 'next/dynamic'
import { history, historyKeymap, defaultKeymap } from '@codemirror/commands'
import { commonmarkLanguage, markdown } from '@codemirror/lang-markdown'
import { Annotation, EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { GFM } from '@lezer/markdown'
import {
  BoldIcon,
  Code2Icon,
  CodeIcon,
  Columns2Icon,
  EyeIcon,
  GitBranchIcon,
  Heading2Icon,
  Heading3Icon,
  ItalicIcon,
  Link2Icon,
  ListChecksIcon,
  ListIcon,
  ListOrderedIcon,
  MessageSquareQuoteIcon,
  MinusIcon,
  PenLineIcon,
  QuoteIcon,
  Redo2Icon,
  SigmaIcon,
  StrikethroughIcon,
  TableIcon,
  Undo2Icon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import {
  buildSlashCommands,
  getActiveSlashMatch,
  insertBlockTemplate,
  insertLinkTemplate,
  markdownFormattingKeymap,
  setLineHeading,
  toggleInlineWrap,
  toggleLinePrefix,
  triggerRedo,
  triggerUndo,
} from './editor-commands'
import { editorTheme, livePreviewExtensions } from './editor-live-preview'
import { MarkdownProse } from './prose'

const LazyMarkdownPreview = dynamic(
  () => import('./preview').then(module => module.MarkdownPreview),
  {
    ssr: false,
    loading: () => <p role="status" className="text-sm text-muted-foreground">Rendering preview…</p>,
  },
)

type EditorViewMode = 'live' | 'split' | 'preview'

type MarkdownEditorProps = {
  id: string
  labelId: string
  value: string
  onChange: (value: string) => void
  variant?: 'card' | 'inline'
  onImageFiles?: (files: File[]) => void
  toolbarSlot?: ReactNode
  statusSlot?: ReactNode
}

export type MarkdownImageInsertion = {
  insert: (markdown: string) => boolean
  release: () => void
}

export type MarkdownEditorHandle = {
  prepareImageInsertion: () => MarkdownImageInsertion | null
  focus: () => void
}

const externalDocumentChange = Annotation.define<boolean>()

function extractImageFiles(dataTransfer: DataTransfer | null | undefined): File[] {
  if (!dataTransfer) return []
  const files: File[] = []
  for (const file of Array.from(dataTransfer.files)) {
    if (file.type.startsWith('image/')) files.push(file)
  }
  return files
}

export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(function MarkdownEditor(
  { id, labelId, value, onChange, variant = 'card', onImageFiles, toolbarSlot, statusSlot },
  ref,
) {
  const { t } = useI18n()
  const containerRef = useRef<HTMLDivElement>(null)
  const parentRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const initialValueRef = useRef(value)
  const onChangeRef = useRef(onChange)
  const onImageFilesRef = useRef(onImageFiles)
  const insertionPoints = useRef(new Set<{ position: number }>())

  const [viewMode, setViewMode] = useState<EditorViewMode>('live')
  const [slashState, setSlashState] = useState<{
    from: number
    to: number
    query: string
    top: number
    left: number
  } | null>(null)
  const [slashIndex, setSlashIndex] = useState(0)

  const slashStateRef = useRef(slashState)
  const slashIndexRef = useRef(slashIndex)

  useEffect(() => {
    slashStateRef.current = slashState
  }, [slashState])

  useEffect(() => {
    slashIndexRef.current = slashIndex
  }, [slashIndex])

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  useEffect(() => {
    onImageFilesRef.current = onImageFiles
  }, [onImageFiles])

  const allSlashCommands = useMemo(() => buildSlashCommands(t), [t])
  const filteredSlashCommands = useMemo(() => {
    if (!slashState) return []
    const q = slashState.query
    if (!q) return allSlashCommands
    return allSlashCommands.filter(item =>
      item.id.includes(q) || item.label.toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q),
    )
  }, [allSlashCommands, slashState])

  const filteredSlashRef = useRef(filteredSlashCommands)
  useEffect(() => {
    filteredSlashRef.current = filteredSlashCommands
    setSlashIndex(current =>
      filteredSlashCommands.length === 0 ? 0 : Math.min(current, filteredSlashCommands.length - 1),
    )
  }, [filteredSlashCommands])

  const updateSlashMenu = useCallback((view: EditorView) => {
    const match = getActiveSlashMatch(view)
    const host = containerRef.current
    if (!match || !host) {
      setSlashState(null)
      return
    }
    let coords: ReturnType<EditorView['coordsAtPos']> = null
    try {
      coords = view.coordsAtPos(match.to)
    } catch {
      coords = null
    }
    const box = host.getBoundingClientRect()
    const top = coords ? Math.max(40, coords.bottom - box.top + 6) : 48
    const left = coords ? Math.max(8, Math.min(coords.left - box.left, Math.max(8, box.width - 240))) : 12
    setSlashState({
      from: match.from,
      to: match.to,
      query: match.query,
      top,
      left,
    })
  }, [])

  useImperativeHandle(ref, () => ({
    focus() {
      viewRef.current?.focus()
    },
    prepareImageInsertion() {
      const view = viewRef.current
      if (!view) return null
      const point = { position: view.state.selection.main.head }
      const points = insertionPoints.current
      points.add(point)
      return {
        release: () => { points.delete(point) },
        insert(markdownImage) {
          if (viewRef.current !== view || !points.delete(point)) return false
          const position = point.position
          const before = position > 0 ? view.state.doc.sliceString(position - 1, position) : ''
          const after = position < view.state.doc.length ? view.state.doc.sliceString(position, position + 1) : ''
          const prefix = before && !/\s/u.test(before) ? ' ' : ''
          const suffix = after && !/\s/u.test(after) ? ' ' : ''
          view.dispatch({
            changes: { from: position, insert: `${prefix}${markdownImage}${suffix}` },
            selection: { anchor: position + prefix.length + markdownImage.length },
            userEvent: 'input',
          })
          view.focus()
          return true
        },
      }
    },
  }), [])

  useEffect(() => {
    const parent = parentRef.current
    if (!parent) return

    const slashKeymap = keymap.of([
      {
        key: 'ArrowDown',
        run: () => {
          const active = slashStateRef.current
          const list = filteredSlashRef.current
          if (!active || list.length === 0) return false
          setSlashIndex(current => (current + 1) % list.length)
          return true
        },
      },
      {
        key: 'ArrowUp',
        run: () => {
          const active = slashStateRef.current
          const list = filteredSlashRef.current
          if (!active || list.length === 0) return false
          setSlashIndex(current => (current - 1 + list.length) % list.length)
          return true
        },
      },
      {
        key: 'Enter',
        run: view => {
          const active = slashStateRef.current
          const list = filteredSlashRef.current
          const item = active ? list[slashIndexRef.current] : undefined
          if (!active || !item) return false
          item.execute(view, { from: active.from, to: active.to })
          setSlashState(null)
          return true
        },
      },
      {
        key: 'Escape',
        run: () => {
          if (!slashStateRef.current) return false
          setSlashState(null)
          return true
        },
      },
    ])

    const state = EditorState.create({
      doc: initialValueRef.current,
      extensions: [
        markdown({ base: commonmarkLanguage, extensions: GFM, pasteURLAsLink: false }),
        history(),
        slashKeymap,
        markdownFormattingKeymap,
        keymap.of([...defaultKeymap, ...historyKeymap]),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({
          id,
          role: 'textbox',
          'aria-labelledby': labelId,
          'aria-multiline': 'true',
          spellcheck: 'true',
        }),
        EditorView.domEventHandlers({
          paste(event) {
            const images = extractImageFiles(event.clipboardData)
            if (images.length === 0 || !onImageFilesRef.current) return false
            event.preventDefault()
            onImageFilesRef.current(images)
            return true
          },
          drop(event) {
            const images = extractImageFiles(event.dataTransfer)
            if (images.length === 0 || !onImageFilesRef.current) return false
            event.preventDefault()
            onImageFilesRef.current(images)
            return true
          },
        }),
        EditorView.updateListener.of(update => {
          if (update.transactions.some(transaction => transaction.annotation(externalDocumentChange))) {
            insertionPoints.current.clear()
          } else if (update.docChanged) {
            for (const point of insertionPoints.current) point.position = update.changes.mapPos(point.position, 1)
          }
          if (update.docChanged && update.transactions.some(transaction =>
            transaction.docChanged && !transaction.annotation(externalDocumentChange))) {
            onChangeRef.current(update.state.doc.toString())
          }
          if (update.docChanged || update.selectionSet) {
            updateSlashMenu(update.view)
          }
        }),
        livePreviewExtensions,
        editorTheme,
      ],
    })
    const view = new EditorView({ state, parent })
    const points = insertionPoints.current
    viewRef.current = view

    return () => {
      points.clear()
      view.destroy()
      viewRef.current = null
    }
  }, [id, labelId, updateSlashMenu])

  useEffect(() => {
    const view = viewRef.current
    if (!view || view.state.doc.toString() === value) return

    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
      annotations: externalDocumentChange.of(true),
    })
  }, [value])

  function runCommand(fn: (view: EditorView) => boolean) {
    const view = viewRef.current
    if (!view) return
    if (viewMode === 'preview') setViewMode('live')
    fn(view)
  }

  function applySlashItem(index: number) {
    const view = viewRef.current
    const active = slashState
    const item = filteredSlashCommands[index]
    if (!view || !active || !item) return
    item.execute(view, { from: active.from, to: active.to })
    setSlashState(null)
  }

  const isInline = variant === 'inline'

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative text-foreground',
        isInline
          ? 'bg-transparent'
          : 'rounded-xl border border-border bg-transparent focus-within:ring-2 focus-within:ring-ring/40',
      )}
    >
      <div
        role="toolbar"
        aria-label={t.editor.toolbarLabel}
        className={cn(
          'sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-background/95 py-1.5 backdrop-blur-sm',
          isInline ? 'mb-3 border-b border-border/80' : 'rounded-t-xl border-b border-border px-2.5',
        )}
      >
        <div className="flex flex-wrap items-center gap-0.5">
          <Button type="button" variant="ghost" size="icon-sm" title={t.editor.undo} aria-label={t.editor.undo} onClick={() => runCommand(triggerUndo)}>
            <Undo2Icon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={t.editor.redo} aria-label={t.editor.redo} onClick={() => runCommand(triggerRedo)}>
            <Redo2Icon className="size-4" />
          </Button>

          <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />

          <Button type="button" variant="ghost" size="icon-sm" title={t.editor.heading2} aria-label={t.editor.heading2} onClick={() => runCommand(view => setLineHeading(view, 2))}>
            <Heading2Icon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={t.editor.heading3} aria-label={t.editor.heading3} onClick={() => runCommand(view => setLineHeading(view, 3))}>
            <Heading3Icon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={`${t.editor.bold} (Ctrl+B)`} aria-label={t.editor.bold} onClick={() => runCommand(view => toggleInlineWrap(view, '**', 'bold'))}>
            <BoldIcon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={`${t.editor.italic} (Ctrl+I)`} aria-label={t.editor.italic} onClick={() => runCommand(view => toggleInlineWrap(view, '*', 'italic'))}>
            <ItalicIcon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={t.editor.strikethrough} aria-label={t.editor.strikethrough} onClick={() => runCommand(view => toggleInlineWrap(view, '~~', 'text'))}>
            <StrikethroughIcon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={`${t.editor.inlineCode} (Ctrl+E)`} aria-label={t.editor.inlineCode} onClick={() => runCommand(view => toggleInlineWrap(view, '`', 'code'))}>
            <CodeIcon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={`${t.editor.link} (Ctrl+K)`} aria-label={t.editor.link} onClick={() => runCommand(insertLinkTemplate)}>
            <Link2Icon className="size-4" />
          </Button>

          <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />

          <Button type="button" variant="ghost" size="icon-sm" title={t.editor.bulletList} aria-label={t.editor.bulletList} onClick={() => runCommand(view => toggleLinePrefix(view, '- '))}>
            <ListIcon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={t.editor.orderedList} aria-label={t.editor.orderedList} onClick={() => runCommand(view => toggleLinePrefix(view, '1. '))}>
            <ListOrderedIcon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={t.editor.taskList} aria-label={t.editor.taskList} onClick={() => runCommand(view => toggleLinePrefix(view, '- [ ] '))}>
            <ListChecksIcon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={t.editor.quote} aria-label={t.editor.quote} onClick={() => runCommand(view => toggleLinePrefix(view, '> '))}>
            <QuoteIcon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={t.editor.calloutNote} aria-label={t.editor.calloutNote} onClick={() => runCommand(view => insertBlockTemplate(view, '> [!NOTE]\n> ', 12))}>
            <MessageSquareQuoteIcon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={t.editor.codeBlock} aria-label={t.editor.codeBlock} onClick={() => runCommand(view => insertBlockTemplate(view, '```ts\n\n```', 6))}>
            <Code2Icon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={t.editor.table} aria-label={t.editor.table} onClick={() => runCommand(view => insertBlockTemplate(view, '| Column 1 | Column 2 |\n| --- | --- |\n| Value 1 | Value 2 |', 2))}>
            <TableIcon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={t.editor.mathBlock} aria-label={t.editor.mathBlock} onClick={() => runCommand(view => insertBlockTemplate(view, '$$\nE = mc^2\n$$', 3))}>
            <SigmaIcon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={t.editor.mermaidBlock} aria-label={t.editor.mermaidBlock} onClick={() => runCommand(view => insertBlockTemplate(view, '```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```', 11))}>
            <GitBranchIcon className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" title={t.editor.divider} aria-label={t.editor.divider} onClick={() => runCommand(view => insertBlockTemplate(view, '---\n\n', 5))}>
            <MinusIcon className="size-4" />
          </Button>

          {toolbarSlot && (
            <>
              <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
              {toolbarSlot}
            </>
          )}
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant={viewMode === 'live' ? 'secondary' : 'ghost'}
            onClick={() => setViewMode('live')}
          >
            <PenLineIcon className="size-3.5" />
            {t.editor.modeLive}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={viewMode === 'split' ? 'secondary' : 'ghost'}
            onClick={() => setViewMode('split')}
          >
            <Columns2Icon className="size-3.5" />
            {t.editor.modeSplit}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={viewMode === 'preview' ? 'secondary' : 'ghost'}
            onClick={() => setViewMode('preview')}
          >
            <EyeIcon className="size-3.5" />
            {t.editor.modePreview}
          </Button>
        </div>
      </div>

      <div className={cn(viewMode === 'split' && 'grid grid-cols-1 gap-6 lg:grid-cols-2')}>
        <div className={cn(viewMode === 'preview' && 'hidden', isInline && '[&_.cm-content]:px-0 [&_.cm-line]:px-0')}>
          <div ref={parentRef} />
        </div>
        {(viewMode === 'split' || viewMode === 'preview') && (
          <div
            aria-label={t.editor.modePreview}
            className={cn(
              'min-h-80 overflow-x-auto',
              viewMode === 'split' ? 'border-t pt-4 lg:border-t-0 lg:border-l lg:pl-5 lg:pt-0' : 'py-2',
            )}
          >
            <MarkdownProse>
              <LazyMarkdownPreview source={value} />
            </MarkdownProse>
          </div>
        )}
      </div>

      {slashState && filteredSlashCommands.length > 0 && viewMode !== 'preview' && (
        <div
          role="listbox"
          aria-label={t.editor.slashMenuLabel}
          style={{ top: slashState.top, left: slashState.left }}
          className="absolute z-30 w-60 rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg"
        >
          {filteredSlashCommands.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={idx === slashIndex}
              onMouseDown={event => {
                event.preventDefault()
                applySlashItem(idx)
              }}
              className={cn(
                'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors',
                idx === slashIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60',
              )}
            >
              <span>{item.label}</span>
              <code className="text-xs text-muted-foreground">{item.hint}</code>
            </button>
          ))}
        </div>
      )}

      {statusSlot ?? (
        <p className={cn('text-xs text-muted-foreground', isInline ? 'pt-3' : 'border-t border-border/60 px-3 py-2')}>
          {t.editor.slashHint}
        </p>
      )}
    </div>
  )
})
