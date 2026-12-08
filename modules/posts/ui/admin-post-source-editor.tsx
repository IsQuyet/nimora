'use client'

import { forwardRef, useCallback, useImperativeHandle, useRef, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react'
import { cn } from '@/lib/utils'

export type SourceEditorHandle = {
  prepareImageInsertion: () => { insert: (markdown: string) => boolean; release: () => void } | null
}

type AdminPostSourceEditorProps = {
  id: string
  labelId: string
  value: string
  placeholder?: string
  onChange: (value: string) => void
  onImageFiles?: (files: File[]) => void
  className?: string
}

function extractImageFiles(data: DataTransfer | null): File[] {
  if (!data) return []
  const files: File[] = []
  for (const file of Array.from(data.files ?? [])) {
    if (file.type.startsWith('image/')) files.push(file)
  }
  return files
}

/**
 * 后台纯文本 UTF-8 Markdown 源码编辑器：
 * - 零富文本抽象干扰，完整保留原始语法、转义、代码围栏 meta 与公式源码；
 * - 支持 Tab 缩进与粘贴/拖拽本地图片自动上传并按光标位置插入 Markdown 图片语法。
 */
export const AdminPostSourceEditor = forwardRef<SourceEditorHandle, AdminPostSourceEditorProps>(
  function AdminPostSourceEditor(
    { id, labelId, value, placeholder, onChange, onImageFiles, className },
    ref,
  ) {
    const textareaRef = useRef<HTMLTextAreaElement>(null)
    const latestValueRef = useRef(value)
    latestValueRef.current = value
    const anchorsRef = useRef<Set<{ start: number; end: number }>>(new Set())

    function adjustAnchors(prev: string, next: string) {
      if (anchorsRef.current.size === 0 || prev === next) return
      let prefixLen = 0
      const minLen = Math.min(prev.length, next.length)
      while (prefixLen < minLen && prev.charCodeAt(prefixLen) === next.charCodeAt(prefixLen)) {
        prefixLen += 1
      }
      let suffixLen = 0
      const maxSuffix = minLen - prefixLen
      while (
        suffixLen < maxSuffix &&
        prev.charCodeAt(prev.length - 1 - suffixLen) === next.charCodeAt(next.length - 1 - suffixLen)
      ) {
        suffixLen += 1
      }
      const changeStart = prefixLen
      const changeEndPrev = prev.length - suffixLen
      const delta = next.length - prev.length
      for (const anchor of anchorsRef.current) {
        if (anchor.start >= changeEndPrev) {
          anchor.start += delta
          anchor.end += delta
        } else if (anchor.end > changeStart) {
          anchor.start = Math.min(anchor.start, changeStart)
          anchor.end = Math.max(anchor.start, Math.min(next.length, anchor.end + delta))
        }
      }
    }

    const applyChange = useCallback((next: string) => {
      adjustAnchors(latestValueRef.current, next)
      latestValueRef.current = next
      onChange(next)
    }, [onChange])

    useImperativeHandle(
      ref,
      () => ({
        prepareImageInsertion() {
          const el = textareaRef.current
          const anchor = {
            start: el ? el.selectionStart : latestValueRef.current.length,
            end: el ? el.selectionEnd : latestValueRef.current.length,
          }
          anchorsRef.current.add(anchor)
          return {
            insert(markdown: string) {
              anchorsRef.current.delete(anchor)
              const current = latestValueRef.current
              const safeStart = Math.max(0, Math.min(anchor.start, current.length))
              const safeEnd = Math.max(safeStart, Math.min(anchor.end, current.length))
              const prefix = current.slice(0, safeStart)
              const suffix = current.slice(safeEnd)
              const lead = prefix.length > 0 && !prefix.endsWith('\n') ? '\n\n' : ''
              const trail = suffix.length > 0 && !suffix.startsWith('\n') ? '\n\n' : ''
              const next = `${prefix}${lead}${markdown}${trail}${suffix}`
              applyChange(next)
              const nextCaret = prefix.length + lead.length + markdown.length
              window.requestAnimationFrame(() => {
                const target = textareaRef.current
                if (!target) return
                target.focus()
                target.setSelectionRange(nextCaret, nextCaret)
              })
              return true
            },
            release() {
              anchorsRef.current.delete(anchor)
            },
          }
        },
      }),
      [applyChange],
    )

    function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
      if (event.key !== 'Tab' || event.metaKey || event.ctrlKey || event.altKey) return
      event.preventDefault()
      const el = event.currentTarget
      const start = el.selectionStart
      const end = el.selectionEnd
      const next = `${value.slice(0, start)}  ${value.slice(end)}`
      applyChange(next)
      window.requestAnimationFrame(() => {
        el.setSelectionRange(start + 2, start + 2)
      })
    }

    function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
      const images = extractImageFiles(event.clipboardData)
      if (images.length > 0 && onImageFiles) {
        event.preventDefault()
        onImageFiles(images)
      }
    }

    function handleDrop(event: DragEvent<HTMLTextAreaElement>) {
      const images = extractImageFiles(event.dataTransfer)
      if (images.length > 0 && onImageFiles) {
        event.preventDefault()
        onImageFiles(images)
      }
    }

    return (
      <div className={cn('rounded-xl border border-border bg-card/60 transition-colors focus-within:border-ring', className)}>
        <textarea
          ref={textareaRef}
          id={id}
          aria-labelledby={labelId}
          value={value}
          placeholder={placeholder}
          spellCheck={false}
          onChange={event => applyChange(event.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onDrop={handleDrop}
          className="block min-h-[58vh] w-full resize-y rounded-xl bg-transparent px-4 py-3.5 font-mono text-sm leading-7 text-foreground outline-none placeholder:text-muted-foreground"
        />
      </div>
    )
  },
)
