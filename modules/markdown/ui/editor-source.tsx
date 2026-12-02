'use client'

import { forwardRef, useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { commonmarkLanguage, markdown } from '@codemirror/lang-markdown'
import { Annotation, EditorState, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, keymap, type DecorationSet } from '@codemirror/view'
import { GFM } from '@lezer/markdown'
import { computeSourceLineGutter } from '@/lib/text-diff'
import { markdownFormattingKeymap } from './editor-commands'

export type SourceImageInsertion = {
  insert: (markdown: string) => boolean
  release: () => void
}

export type SourceMarkdownEditorHandle = {
  prepareImageInsertion: () => SourceImageInsertion | null
  focus: () => void
}

type SourceMarkdownEditorProps = {
  id: string
  labelId: string
  value: string
  onChange: (value: string) => void
  inline?: boolean
  diffBaseline?: string | null
  showDiffGutter?: boolean
  onImageFiles?: (files: File[]) => void
  /** 供 next/dynamic 懒加载时显式透传 imperative handle 引用。 */
  editorRef?: Ref<SourceMarkdownEditorHandle>
}

const externalDocumentChange = Annotation.define<boolean>()

type DiffGutterConfig = {
  baseline: string | null
  enabled: boolean
}

type SourceGutterState = DiffGutterConfig & {
  decorations: DecorationSet
}

const setDiffGutterEffect = StateEffect.define<DiffGutterConfig>()

function buildSourceLineDecorations(state: EditorState, config: DiffGutterConfig): DecorationSet {
  if (!config.enabled || config.baseline === null) return Decoration.none

  const docText = state.doc.toString()
  if (docText === config.baseline) return Decoration.none

  const { lineKinds, deletedAfterLine } = computeSourceLineGutter(config.baseline, docText)
  if (lineKinds.size === 0 && deletedAfterLine.size === 0) return Decoration.none

  const builder = new RangeSetBuilder<Decoration>()
  for (let lineNumber = 1; lineNumber <= state.doc.lines; lineNumber += 1) {
    const kind = lineKinds.get(lineNumber)
    const hasDeleteAfter = deletedAfterLine.has(lineNumber)
    const hasDeleteBefore = lineNumber === 1 && deletedAfterLine.has(0)
    if (!kind && !hasDeleteAfter && !hasDeleteBefore) continue

    const classes: string[] = []
    const attributes: Record<string, string> = {}
    if (kind === 'add') {
      classes.push('cm-diff-add')
      attributes['data-diff-gutter'] = 'add'
    } else if (kind === 'modify') {
      classes.push('cm-diff-modify')
      attributes['data-diff-gutter'] = 'modify'
    }
    if (hasDeleteAfter) {
      classes.push('cm-diff-delete-after')
      attributes['data-diff-delete'] = 'after'
    }
    if (hasDeleteBefore) {
      classes.push('cm-diff-delete-before')
      attributes['data-diff-delete'] = attributes['data-diff-delete'] ? 'both' : 'before'
    }
    const lineStart = state.doc.line(lineNumber).from
    builder.add(lineStart, lineStart, Decoration.line({ attributes: { class: classes.join(' '), ...attributes } }))
  }
  return builder.finish()
}

function createSourceGutterField(initial: DiffGutterConfig) {
  return StateField.define<SourceGutterState>({
    create(state) {
      return {
        ...initial,
        decorations: buildSourceLineDecorations(state, initial),
      }
    },
    update(prev, tr) {
      let nextConfig: DiffGutterConfig = prev
      let configChanged = false
      for (const effect of tr.effects) {
        if (effect.is(setDiffGutterEffect)) {
          nextConfig = effect.value
          configChanged = true
        }
      }
      if (!configChanged && !tr.docChanged) return prev
      const previewState = tr.state
      return {
        ...nextConfig,
        decorations: buildSourceLineDecorations(previewState, nextConfig),
      }
    },
    provide: field => EditorView.decorations.from(field, value => value.decorations),
  })
}

const sourceTheme = EditorView.theme({
  '&': {
    backgroundColor: 'transparent',
    color: 'var(--foreground)',
    fontSize: '0.9375rem',
  },
  '&.cm-focused': {
    outline: 'none',
  },
  '.cm-scroller': {
    fontFamily: 'var(--font-mono)',
    lineHeight: '1.7',
    minHeight: '22rem',
  },
  '.cm-content': {
    padding: '0.75rem 0.25rem 1.75rem',
    caretColor: 'var(--foreground)',
  },
  '.cm-line': {
    padding: '0.0625rem 0.25rem',
  },
  '.cm-cursor': {
    borderLeftColor: 'var(--foreground)',
  },
  '&.cm-focused .cm-selectionBackground': {
    backgroundColor: 'color-mix(in oklab, var(--primary) 22%, transparent)',
  },
  '.cm-selectionBackground': {
    backgroundColor: 'color-mix(in oklab, var(--foreground) 10%, transparent)',
  },
})

function extractImageFiles(dataTransfer: DataTransfer | null | undefined): File[] {
  if (!dataTransfer) return []
  const files: File[] = []
  for (const file of Array.from(dataTransfer.files)) {
    if (file.type.startsWith('image/')) files.push(file)
  }
  return files
}

/**
 * 轻量纯文本 Markdown 源码编辑器，供从“可视化”切换查看或精细修改原始 Markdown 语法（如复杂属性、批量粘贴）。
 */
export const SourceMarkdownEditor = forwardRef<SourceMarkdownEditorHandle, SourceMarkdownEditorProps>(
  function SourceMarkdownEditor(
    { id, labelId, value, onChange, inline = false, diffBaseline = null, showDiffGutter = true, onImageFiles, editorRef },
    ref,
  ) {
    const parentRef = useRef<HTMLDivElement>(null)
    const viewRef = useRef<EditorView | null>(null)
    const initialValueRef = useRef(value)
    const initialGutterConfigRef = useRef<DiffGutterConfig>({ baseline: diffBaseline, enabled: showDiffGutter })
    const onChangeRef = useRef(onChange)
    const onImageFilesRef = useRef(onImageFiles)
    const insertionPoints = useRef(new Set<{ position: number }>())

    useEffect(() => {
      onChangeRef.current = onChange
    }, [onChange])

    useEffect(() => {
      onImageFilesRef.current = onImageFiles
    }, [onImageFiles])

    useImperativeHandle(editorRef ?? ref, () => ({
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

      const state = EditorState.create({
        doc: initialValueRef.current,
        extensions: [
          markdown({ base: commonmarkLanguage, extensions: GFM, pasteURLAsLink: false }),
          history(),
          markdownFormattingKeymap,
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({
            id,
            role: 'textbox',
            'aria-labelledby': labelId,
            'aria-multiline': 'true',
            spellcheck: 'false',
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
            if (
              update.docChanged &&
              update.transactions.some(transaction =>
                transaction.docChanged && !transaction.annotation(externalDocumentChange),
              )
            ) {
              onChangeRef.current(update.state.doc.toString())
            }
          }),
          createSourceGutterField(initialGutterConfigRef.current),
          sourceTheme,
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
    }, [id, labelId])

    useEffect(() => {
      initialGutterConfigRef.current = { baseline: diffBaseline, enabled: showDiffGutter }
      const view = viewRef.current
      if (!view) return
      view.dispatch({
        effects: setDiffGutterEffect.of({ baseline: diffBaseline, enabled: showDiffGutter }),
        annotations: externalDocumentChange.of(true),
      })
    }, [diffBaseline, showDiffGutter])

    useEffect(() => {
      const view = viewRef.current
      if (!view || view.state.doc.toString() === value) return

      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
        annotations: externalDocumentChange.of(true),
      })
    }, [value])

    return (
      <div className={inline ? '-ml-3 [&_.cm-content]:px-0 [&_.cm-line]:pl-3 [&_.cm-line]:pr-0' : 'px-3 [&_.cm-line]:pl-3'}>
        <div ref={parentRef} />
      </div>
    )
  },
)
