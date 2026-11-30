'use client'

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { commonmarkLanguage, markdown } from '@codemirror/lang-markdown'
import { Annotation, EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { GFM } from '@lezer/markdown'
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
  onImageFiles?: (files: File[]) => void
}

const externalDocumentChange = Annotation.define<boolean>()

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
  function SourceMarkdownEditor({ id, labelId, value, onChange, inline = false, onImageFiles }, ref) {
    const parentRef = useRef<HTMLDivElement>(null)
    const viewRef = useRef<EditorView | null>(null)
    const initialValueRef = useRef(value)
    const onChangeRef = useRef(onChange)
    const onImageFilesRef = useRef(onImageFiles)
    const insertionPoints = useRef(new Set<{ position: number }>())

    useEffect(() => {
      onChangeRef.current = onChange
    }, [onChange])

    useEffect(() => {
      onImageFilesRef.current = onImageFiles
    }, [onImageFiles])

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
      const view = viewRef.current
      if (!view || view.state.doc.toString() === value) return

      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
        annotations: externalDocumentChange.of(true),
      })
    }, [value])

    return (
      <div className={inline ? '[&_.cm-content]:px-0 [&_.cm-line]:px-0' : 'px-3'}>
        <div ref={parentRef} />
      </div>
    )
  },
)
