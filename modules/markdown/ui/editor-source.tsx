'use client'

import { forwardRef, useEffect, useImperativeHandle, useRef, type Ref } from 'react'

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
  editorRef?: Ref<SourceMarkdownEditorHandle>
}

function extractImageFiles(dataTransfer: DataTransfer | null | undefined): File[] {
  if (!dataTransfer) return []
  const files: File[] = []
  for (const file of Array.from(dataTransfer.files)) {
    if (file.type.startsWith('image/')) files.push(file)
  }
  return files
}

/**
 * 轻量纯文本 Markdown 源码兜底编辑器（原生 `<textarea>`）。
 * 主编辑体验统一收口在 Tiptap 3（Visual 模式），Source 模式仅用于偶发查看或批量粘贴原始 Markdown。
 */
export const SourceMarkdownEditor = forwardRef<SourceMarkdownEditorHandle, SourceMarkdownEditorProps>(
  function SourceMarkdownEditor(
    { id, labelId, value, onChange, inline = false, onImageFiles, editorRef },
    ref,
  ) {
    const textareaRef = useRef<HTMLTextAreaElement>(null)
    const valueRef = useRef(value)
    const onChangeRef = useRef(onChange)
    const insertionPoints = useRef(new Set<{ position: number }>())

    useEffect(() => {
      valueRef.current = value
    }, [value])

    useEffect(() => {
      onChangeRef.current = onChange
    }, [onChange])

    useImperativeHandle(editorRef ?? ref, () => ({
      focus() {
        textareaRef.current?.focus()
      },
      prepareImageInsertion() {
        const element = textareaRef.current
        if (!element) return null
        const point = { position: element.selectionStart ?? valueRef.current.length }
        const points = insertionPoints.current
        points.add(point)
        return {
          release: () => {
            points.delete(point)
          },
          insert(markdownImage) {
            if (textareaRef.current !== element || !points.delete(point)) return false
            const current = valueRef.current
            const position = Math.max(0, Math.min(point.position, current.length))
            const before = position > 0 ? current.slice(position - 1, position) : ''
            const after = position < current.length ? current.slice(position, position + 1) : ''
            const prefix = before && !/\s/u.test(before) ? ' ' : ''
            const suffix = after && !/\s/u.test(after) ? ' ' : ''
            const inserted = `${prefix}${markdownImage}${suffix}`
            const nextValue = `${current.slice(0, position)}${inserted}${current.slice(position)}`
            const nextCursor = position + prefix.length + markdownImage.length
            valueRef.current = nextValue
            onChangeRef.current(nextValue)
            requestAnimationFrame(() => {
              if (textareaRef.current === element) {
                element.focus()
                element.setSelectionRange(nextCursor, nextCursor)
              }
            })
            return true
          },
        }
      },
    }), [])

    function handleChange(nextValue: string) {
      const prev = valueRef.current
      if (insertionPoints.current.size > 0 && nextValue !== prev) {
        const delta = nextValue.length - prev.length
        const caret = textareaRef.current?.selectionStart ?? nextValue.length
        const changeAnchor = Math.max(0, caret - Math.max(0, delta))
        for (const point of insertionPoints.current) {
          if (point.position >= changeAnchor) {
            point.position = Math.max(0, Math.min(nextValue.length, point.position + delta))
          }
        }
      }
      valueRef.current = nextValue
      onChange(nextValue)
    }

    return (
      <div className={inline ? 'w-full' : 'px-4 py-3'}>
        <textarea
          ref={textareaRef}
          id={id}
          aria-labelledby={labelId}
          spellCheck={false}
          value={value}
          onChange={event => handleChange(event.target.value)}
          onPaste={event => {
            const images = extractImageFiles(event.clipboardData)
            if (images.length === 0 || !onImageFiles) return
            event.preventDefault()
            onImageFiles(images)
          }}
          onDrop={event => {
            const images = extractImageFiles(event.dataTransfer)
            if (images.length === 0 || !onImageFiles) return
            event.preventDefault()
            onImageFiles(images)
          }}
          className="min-h-88 w-full resize-y bg-transparent py-2 font-mono text-[0.9375rem] leading-7 text-foreground outline-none"
        />
      </div>
    )
  },
)
