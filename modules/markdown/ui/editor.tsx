'use client'

import 'katex/dist/katex.min.css'
import './prose.css'

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Markdown } from '@tiptap/markdown'
import { TableKit } from '@tiptap/extension-table'
import { TaskItem } from '@tiptap/extension-list'
import { Placeholder } from '@tiptap/extensions'
import { EditorContent, useEditor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import StarterKit from '@tiptap/starter-kit'
import { toast } from 'sonner'
import {
  BoldIcon,
  CheckIcon,
  CodeIcon,
  Heading2Icon,
  Heading3Icon,
  ItalicIcon,
  Link2Icon,
  Link2OffIcon,
  MinusIcon,
  PlusIcon,
  SigmaIcon,
  SparklesIcon,
  StrikethroughIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { isCompactTouchViewport } from '@/lib/breakpoints'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import {
  getCurrentLiveWritingContext,
  requestAgentInlineAsk,
} from '@/lib/writing-context-bridge'
import type { MermaidSvgMap } from '../mermaid-static'
import { MARKDOWN_PROSE_CLASS } from './prose'
import { HEADINGS_LAYOUT_EVENT } from './toc'
import { diffGutterPluginKey, TiptapDiffGutter } from './tiptap-diff-gutter'
import {
  AnchoredImage,
  DoubleDollarBlockMath,
  DoubleDollarInlineMath,
  FootnoteDefinition,
  FootnoteRef,
  GfmTaskList,
  GithubAlert,
  HeadingAnchorIds,
  imageAnchorPluginKey,
  isAllowedImageSrc,
} from './tiptap-extensions'
import { DesktopBlockHandle } from './block-handle'
import { MobileKeyboardToolbar } from './mobile-keyboard-toolbar'
import {
  addColumnAfterSmart,
  addRowAfterSmart,
  deleteColumnSmart,
  deleteRowSmart,
} from './table-commands'
import { EditorMode, MermaidSvgCache } from './editor-context'
import { EditableMermaid } from './fence-node-view'
import { TiptapShikiCodeBlock } from './tiptap-shiki-code-block'
import {
  buildTiptapSlashCommands,
  getTiptapSlashMatch,
  type TiptapSlashCommandItem,
} from './tiptap-slash-menu'

type MathEditTarget = {
  kind: 'inlineMath' | 'blockMath'
  pos: number
  latex: string
  top: number
  left: number
}

type FootnoteEditTarget = {
  refPos: number
  originalIdentifier: string
  identifier: string
  definitionPos: number | null
  body: string
  top: number
  left: number
}

const MATH_POPOVER_WIDTH = 416
const MATH_POPOVER_HEIGHT = 92
const FOOTNOTE_POPOVER_HEIGHT = 132

function computeAnchoredPopoverPosition(
  anchor: { left: number; top: number; bottom: number },
  height: number,
): { top: number; left: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768
  const width = Math.min(MATH_POPOVER_WIDTH, Math.max(240, vw - 24))
  const left = Math.max(12, Math.min(anchor.left, Math.max(12, vw - width - 12)))
  const preferBelow = anchor.bottom + 8
  const fitsBelow = preferBelow + height <= vh - 12
  const flipAbove = anchor.top - height - 8
  const top =
    fitsBelow || flipAbove < 12
      ? Math.max(12, Math.min(preferBelow, Math.max(12, vh - height - 12)))
      : flipAbove
  return { top, left }
}

function computeMathPopoverPosition(anchor: { left: number; top: number; bottom: number }): {
  top: number
  left: number
} {
  return computeAnchoredPopoverPosition(anchor, MATH_POPOVER_HEIGHT)
}

type MarkdownEditorProps = {
  id: string
  labelId: string
  value: string
  onChange: (value: string) => void
  variant?: 'card' | 'inline'
  diffBaseline?: string | null
  showDiffGutter?: boolean
  mermaidSvgs?: MermaidSvgMap
  immediatelyRender?: boolean
  onRequestImage?: () => void
  onImageFiles?: (files: File[]) => void
  onReady?: () => void
  toolbarSlot?: ReactNode
  statusSlot?: ReactNode
} & (
  // 可切换的文章页面由外壳提供工具栏，编辑权限只控制正文交互。
  | { chromeless: true; editable?: boolean }
  | { chromeless?: false; editable?: never }
)

function looksLikeMarkdownText(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return false
  return (
    /^#{1,6}[ \t]+\S/m.test(trimmed) ||
    /^(?:```|~~~)/m.test(trimmed) ||
    /^[ \t]*(?:[-*+]|[0-9]+\.)[ \t]+\S/m.test(trimmed) ||
    /^>[ \t]*(?:\[!(?:note|tip|important|warning|caution)\]|\S)/im.test(trimmed) ||
    /^\|.+\|\r?\n\|[ \t:|-]+\|/m.test(trimmed) ||
    /\*\*[^*\r\n]+\*\*/.test(trimmed) ||
    /~~[^~\r\n]+~~/.test(trimmed) ||
    /!?\[[^\]]+\]\([^)\s]+\)/.test(trimmed) ||
    /\$\$(?:\\\$|[^$])+?\$\$/.test(trimmed)
  )
}

function cleanSerializedMarkdown(markdown: string): string {
  // CommonMark / GFM 中词内下划线（如 PUBLIC_MARKER、snake_case）不触发斜体，去除 @tiptap/markdown 冗余的 \_ 转义（跳过代码围栏）
  const lines = markdown.split('\n')
  let activeFenceChar: '`' | '~' | null = null
  let activeFenceLength = 0
  return lines
    .map(line => {
      if (!activeFenceChar) {
        const openMatch = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line)
        if (openMatch) {
          activeFenceChar = openMatch[1][0] as '`' | '~'
          activeFenceLength = openMatch[1].length
          return line
        }
        return line.replace(/([A-Za-z0-9])\\_(?=[A-Za-z0-9])/g, '$1_')
      }
      const closePattern =
        activeFenceChar === '`'
          ? new RegExp(`^[ \\t]{0,3}\`{${activeFenceLength},}[ \\t]*$`)
          : new RegExp(`^[ \\t]{0,3}~{${activeFenceLength},}[ \\t]*$`)
      if (closePattern.test(line)) {
        activeFenceChar = null
        activeFenceLength = 0
      }
      return line
    })
    .join('\n')
}

function stripInlineCodeSpans(line: string): string {
  let result = ''
  let index = 0
  while (index < line.length) {
    if (line[index] === '`') {
      let tickCount = 1
      while (index + tickCount < line.length && line[index + tickCount] === '`') {
        tickCount += 1
      }
      const delimiter = '`'.repeat(tickCount)
      const closeIndex = line.indexOf(delimiter, index + tickCount)
      if (closeIndex !== -1) {
        index = closeIndex + tickCount
        continue
      }
      result += delimiter
      index += tickCount
      continue
    }
    result += line[index]
    index += 1
  }
  return result
}

/** 扫描 Markdown 正文中的非法图片路径，跳过围栏代码块与行内代码片段以避免误报语法示例。 */
export function findFirstDisallowedImageSrc(markdown: string): string | null {
  const lines = markdown.replaceAll('\r\n', '\n').split('\n')
  let activeFenceChar: '`' | '~' | null = null
  let activeFenceLength = 0
  const pattern = /!\[[^\]]*\]\(([^)\s]+)\)/g

  for (const rawLine of lines) {
    const line = rawLine.replace(/^(?:[ \t]{0,3}>[ \t]?)+/, '')
    if (!activeFenceChar) {
      const openMatch = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line)
      if (openMatch) {
        activeFenceChar = openMatch[1][0] as '`' | '~'
        activeFenceLength = openMatch[1].length
        continue
      }
      const outsideCode = stripInlineCodeSpans(line)
      pattern.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = pattern.exec(outsideCode)) !== null) {
        const src = match[1]
        if (!isAllowedImageSrc(src)) return src
      }
      continue
    }
    const closePattern =
      activeFenceChar === '`'
        ? new RegExp(`^[ \\t]{0,3}\`{${activeFenceLength},}[ \\t]*$`)
        : new RegExp(`^[ \\t]{0,3}~{${activeFenceLength},}[ \\t]*$`)
    if (closePattern.test(line)) {
      activeFenceChar = null
      activeFenceLength = 0
    }
  }
  return null
}

export type MarkdownImageInsertion = {
  insert: (markdown: string) => boolean
  release: () => void
}

export type MarkdownEditorHandle = {
  prepareImageInsertion: () => MarkdownImageInsertion | null
  focus: () => void
  toggleInsertMenu: (anchorEl?: HTMLElement | null) => void
}

const INSERT_MENU_WIDTH = 256
const INSERT_MENU_MAX_HEIGHT = 288

function computeViewportMenuPosition(anchor: { left: number; top: number; bottom: number }): {
  top: number
  left: number
} {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768
  const left = Math.max(12, Math.min(anchor.left, Math.max(12, vw - INSERT_MENU_WIDTH - 12)))
  const preferBelow = anchor.bottom + 6
  const fitsBelow = preferBelow + INSERT_MENU_MAX_HEIGHT <= vh - 12
  const flipAbove = anchor.top - INSERT_MENU_MAX_HEIGHT - 6
  const top =
    fitsBelow || flipAbove < 12
      ? Math.max(12, Math.min(preferBelow, Math.max(12, vh - INSERT_MENU_MAX_HEIGHT - 12)))
      : flipAbove
  return { top, left }
}

function extractImageFiles(dataTransfer: DataTransfer | null | undefined): File[] {
  if (!dataTransfer) return []
  const files: File[] = []
  for (const file of Array.from(dataTransfer.files)) {
    if (file.type.startsWith('image/')) files.push(file)
  }
  return files
}

function parseMarkdownImageToken(markdown: string): { src: string; alt: string } | null {
  const match = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(markdown.trim())
  if (!match) return null
  return { alt: match[1] ?? '', src: match[2] }
}

/**
 * 纯 Tiptap 3 + `@tiptap/markdown` 所见即所得 Markdown 编辑器。
 * 与全站 `MarkdownProse` 共用同一套 `.prose`、Shiki 与 KaTeX 渲染体系，实现单一纯正 WYSIWYG 写作且库内保留纯净 UTF-8 Markdown。
 */
export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(function MarkdownEditor(
  {
    id,
    labelId,
    value,
    onChange,
    variant = 'card',
    chromeless = false,
    editable = true,
    diffBaseline = null,
    showDiffGutter = true,
    mermaidSvgs,
    immediatelyRender = false,
    onRequestImage,
    onImageFiles,
    onReady,
    toolbarSlot,
    statusSlot,
  },
  ref,
) {
  const { t } = useI18n()
  const containerRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<ReturnType<typeof useEditor>>(null)
  const onChangeRef = useRef(onChange)
  const onImageFilesRef = useRef(onImageFiles)
  const onRequestImageRef = useRef(onRequestImage)
  const onReadyRef = useRef(onReady)
  const reportedReadyEditorRef = useRef<ReturnType<typeof useEditor>>(null)
  const lastEmittedMarkdownRef = useRef(value)
  const anchorCounterRef = useRef(0)
  const isUnmountedRef = useRef(false)
  const lastDisallowedNoticeRef = useRef<string | null>(null)
  const disallowedImageMessageRef = useRef(t.editor.disallowedImageNotice)

  useEffect(() => {
    disallowedImageMessageRef.current = t.editor.disallowedImageNotice
  }, [t.editor.disallowedImageNotice])

  useEffect(() => {
    isUnmountedRef.current = false
    return () => {
      isUnmountedRef.current = true
    }
  }, [])

  const notifyDisallowedImage = useCallback((src: string) => {
    const trimmed = src.trim()
    if (!trimmed) return
    queueMicrotask(() => {
      if (isUnmountedRef.current) return
      if (lastDisallowedNoticeRef.current === trimmed) return
      lastDisallowedNoticeRef.current = trimmed
      toast.warning(disallowedImageMessageRef.current(trimmed), {
        id: 'nimora-editor-disallowed-image',
      })
    })
  }, [])

  useEffect(() => {
    const badSrc = findFirstDisallowedImageSrc(value)
    if (badSrc) {
      notifyDisallowedImage(badSrc)
    } else {
      lastDisallowedNoticeRef.current = null
    }
  }, [notifyDisallowedImage, value])
  const [slashState, setSlashState] = useState<{
    from: number
    to: number
    query: string
    top: number
    left: number
  } | null>(null)
  const [slashIndex, setSlashIndex] = useState(0)
  const [manualInsertPos, setManualInsertPos] = useState<{ top: number; left: number } | null>(null)
  const manualInsertOpen = manualInsertPos !== null
  const [linkInputOpen, setLinkInputOpen] = useState(false)
  const [linkHref, setLinkHref] = useState('')
  const [editorFocused, setEditorFocused] = useState(false)
  const [mathTarget, setMathTarget] = useState<MathEditTarget | null>(null)
  const mathPopoverRef = useRef<HTMLDivElement>(null)
  const mathInputRef = useRef<HTMLInputElement>(null)
  const [footnoteTarget, setFootnoteTarget] = useState<FootnoteEditTarget | null>(null)
  const footnotePopoverRef = useRef<HTMLDivElement>(null)
  const footnoteBodyInputRef = useRef<HTMLInputElement>(null)

  const openFootnotePopover = useCallback(
    ({ pos, identifier, anchor }: { pos: number; identifier: string; anchor: HTMLElement }) => {
      const activeEditor = editorRef.current
      let definitionPos: number | null = null
      let body = ''
      if (activeEditor && !activeEditor.isDestroyed) {
        activeEditor.state.doc.descendants((node, nodePos) => {
          if (node.type.name === 'footnoteDefinition' && String(node.attrs.identifier ?? '') === identifier) {
            definitionPos = nodePos
            body = node.textContent
            return false
          }
          return undefined
        })
      }
      const rect = anchor.getBoundingClientRect()
      const anchorBox =
        rect.width > 0 || rect.height > 0
          ? { left: rect.left, top: rect.top, bottom: rect.bottom }
          : { left: 24, top: 80, bottom: 112 }
      const { top, left } = computeAnchoredPopoverPosition(anchorBox, FOOTNOTE_POPOVER_HEIGHT)
      setMathTarget(null)
      setFootnoteTarget({
        refPos: pos,
        originalIdentifier: identifier,
        identifier,
        definitionPos,
        body,
        top,
        left,
      })
    },
    [],
  )

  const openMathPopover = useCallback((kind: 'inlineMath' | 'blockMath', pos: number, latex: string) => {
    const activeEditor = editorRef.current
    if (!activeEditor?.isEditable) return
    let anchor = { left: 24, top: 80, bottom: 112 }
    if (activeEditor && !activeEditor.isDestroyed) {
      try {
        const dom = activeEditor.view.nodeDOM(pos)
        if (dom instanceof HTMLElement) {
          const rect = dom.getBoundingClientRect()
          if (rect.width > 0 || rect.height > 0) {
            anchor = { left: rect.left, top: rect.top, bottom: rect.bottom }
          }
        } else {
          const coords = activeEditor.view.coordsAtPos(pos)
          anchor = { left: coords.left, top: coords.top, bottom: coords.bottom }
        }
      } catch {
        // jsdom 未完成布局计算时使用安全默认坐标
      }
    }
    const { top, left } = computeMathPopoverPosition(anchor)
    setFootnoteTarget(null)
    setMathTarget({ kind, pos, latex, top, left })
  }, [])

  useEffect(() => {
    if (!footnoteTarget) return
    const frame = window.requestAnimationFrame(() => {
      footnoteBodyInputRef.current?.focus()
    })
    function handleOutsidePointer(event: MouseEvent) {
      const target = event.target as HTMLElement | null
      if (target && footnotePopoverRef.current?.contains(target)) return
      if (target?.closest('[data-footnote-ref]')) return
      setFootnoteTarget(null)
    }
    document.addEventListener('mousedown', handleOutsidePointer)
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('mousedown', handleOutsidePointer)
    }
  }, [footnoteTarget])

  useEffect(() => {
    if (!mathTarget) return
    const frame = window.requestAnimationFrame(() => {
      mathInputRef.current?.focus()
      mathInputRef.current?.select()
    })
    function handleOutsidePointer(event: MouseEvent) {
      const target = event.target as HTMLElement | null
      if (target && mathPopoverRef.current?.contains(target)) return
      if (target?.closest('.tiptap-mathematics-render')) return
      setMathTarget(null)
    }
    document.addEventListener('mousedown', handleOutsidePointer)
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('mousedown', handleOutsidePointer)
    }
  }, [mathTarget])

  const slashMenuRef = useRef<HTMLDivElement>(null)
  const insertAnchorRef = useRef<HTMLElement | null>(null)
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

  useEffect(() => {
    onRequestImageRef.current = onRequestImage
  }, [onRequestImage])

  useEffect(() => {
    onReadyRef.current = onReady
  }, [onReady])

  const allSlashCommands = useMemo(
    () =>
      buildTiptapSlashCommands(t, {
        onInsertImage: onRequestImage ? () => onRequestImageRef.current?.() : undefined,
      }),
    [onRequestImage, t],
  )
  const filteredSlashCommands = useMemo(() => {
    if (manualInsertOpen && !slashState) return allSlashCommands
    if (!slashState) return []
    const q = slashState.query
    if (!q) return allSlashCommands
    return allSlashCommands.filter(
      item =>
        item.id.includes(q)
        || item.label.toLowerCase().includes(q)
        || item.keywords.toLowerCase().includes(q),
    )
  }, [allSlashCommands, manualInsertOpen, slashState])

  const filteredSlashRef = useRef<TiptapSlashCommandItem[]>(filteredSlashCommands)
  useEffect(() => {
    filteredSlashRef.current = filteredSlashCommands
    setSlashIndex(current =>
      filteredSlashCommands.length === 0 ? 0 : Math.min(current, filteredSlashCommands.length - 1),
    )
  }, [filteredSlashCommands])

  const editor = useEditor({
    immediatelyRender,
    editable,
    content: value,
    contentType: 'markdown',
    extensions: [
      StarterKit.configure({
        codeBlock: false,
        trailingNode: false,
        link: {
          openOnClick: false,
          autolink: true,
        },
      }),
      TiptapShikiCodeBlock,
      EditableMermaid,
      Markdown.configure({
        markedOptions: {
          gfm: true,
          breaks: false,
        },
      }),
      TableKit.configure({
        table: {
          resizable: false,
        },
      }),
      GfmTaskList,
      TaskItem.configure({
        nested: true,
        HTMLAttributes: {
          'data-type': 'taskItem',
        },
      }),
      DoubleDollarInlineMath.configure({
        katexOptions: {
          strict: 'ignore',
          throwOnError: false,
        },
        onClick: (node, pos) => {
          openMathPopover('inlineMath', pos, String(node.attrs.latex ?? ''))
        },
      }),
      DoubleDollarBlockMath.configure({
        katexOptions: {
          strict: 'ignore',
          displayMode: true,
          throwOnError: false,
        },
        onClick: (node, pos) => {
          openMathPopover('blockMath', pos, String(node.attrs.latex ?? ''))
        },
      }),
      GithubAlert,
      FootnoteRef.configure({
        onEdit: openFootnotePopover,
      }),
      FootnoteDefinition,
      AnchoredImage.configure({
        onDisallowedImage: notifyDisallowedImage,
      }),
      HeadingAnchorIds,
      TiptapDiffGutter.configure({
        baseline: diffBaseline,
        enabled: showDiffGutter,
      }),
      Placeholder.configure({
        placeholder: t.editor.bodyPlaceholder,
      }),
    ],
    editorProps: {
      attributes: {
        id,
        role: 'textbox',
        'aria-labelledby': labelId,
        'aria-multiline': 'true',
        spellcheck: 'true',
        class: cn(MARKDOWN_PROSE_CLASS, 'outline-none', !chromeless && 'min-h-80'),
      },
      handlePaste: (view, event) => {
        if (!view.editable) return false
        const images = extractImageFiles(event.clipboardData)
        if (images.length > 0 && onImageFilesRef.current) {
          event.preventDefault()
          onImageFilesRef.current(images)
          return true
        }

        // 在代码块外粘贴纯文本 Markdown 时自动解析为富文本块，并显式提醒非法相对图片路径
        const isInCodeBlock = view.state.selection.$from.parent.type.name === 'codeBlock'
        if (isInCodeBlock || !event.clipboardData) return false

        const html = event.clipboardData.getData('text/html')
        const plainText = event.clipboardData.getData('text/plain')
        if (!plainText || html.trim().length > 0 || !looksLikeMarkdownText(plainText)) {
          return false
        }

        const badSrc = findFirstDisallowedImageSrc(plainText)
        if (badSrc) {
          notifyDisallowedImage(badSrc)
        }

        const activeEditor = editorRef.current
        if (activeEditor && !activeEditor.isDestroyed) {
          event.preventDefault()
          activeEditor.commands.insertContent(plainText, { contentType: 'markdown' })
          return true
        }
        return false
      },
      handleDrop: (view, event) => {
        if (!view.editable) return false
        const images = extractImageFiles(event.dataTransfer)
        if (images.length === 0 || !onImageFilesRef.current) return false
        event.preventDefault()
        onImageFilesRef.current(images)
        return true
      },
      handleKeyDown: (view, event) => {
        if (!view.editable) return false
        const active = slashStateRef.current
        const list = filteredSlashRef.current
        if (!active || list.length === 0) return false

        if (event.key === 'ArrowDown') {
          event.preventDefault()
          setSlashIndex(current => (current + 1) % list.length)
          return true
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault()
          setSlashIndex(current => (current - 1 + list.length) % list.length)
          return true
        }
        if (event.key === 'Enter') {
          event.preventDefault()
          const item = list[slashIndexRef.current]
          if (item && editor) {
            item.execute(editor, { from: active.from, to: active.to })
          }
          setSlashState(null)
          return true
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          setSlashState(null)
          return true
        }
        return false
      },
    },
    onUpdate: ({ editor: activeEditor }) => {
      const nextMarkdown = cleanSerializedMarkdown(activeEditor.getMarkdown())
      lastEmittedMarkdownRef.current = nextMarkdown
      onChangeRef.current(nextMarkdown)
    },
  })

  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed) return
    if (editor.isEditable !== editable) editor.setEditable(editable, false)
    if (!editable) {
      setMathTarget(null)
      setFootnoteTarget(null)
      setManualInsertPos(null)
      setSlashState(null)
      setLinkInputOpen(false)
    }
  }, [editor, editable])

  useEffect(() => {
    editorRef.current = editor
    if (!editor || editor.isDestroyed || reportedReadyEditorRef.current === editor) return
    // 等待一帧让 @tiptap/react EditorContent 完成全部 ReactNodeView 门户挂载后再通知就绪，
    // 避免双缓冲切换在代码块/提示块顶栏尚未入树时提前揭幕造成瞬时高度回缩。
    const frame = window.requestAnimationFrame(() => {
      if (isUnmountedRef.current || editor.isDestroyed || reportedReadyEditorRef.current === editor) return
      reportedReadyEditorRef.current = editor
      onReadyRef.current?.()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [editor])

  const resolveManualInsertPosition = useCallback((anchorEl?: HTMLElement | null) => {
    if (anchorEl) {
      const rect = anchorEl.getBoundingClientRect()
      return computeViewportMenuPosition({
        left: rect.left,
        top: rect.top,
        bottom: rect.bottom,
      })
    }

    if (editor && !editor.isDestroyed) {
      try {
        const coords = editor.view.coordsAtPos(editor.state.selection.from)
        const vh = typeof window !== 'undefined' ? window.innerHeight : 768
        if (coords.bottom >= 0 && coords.top <= vh) {
          return computeViewportMenuPosition(coords)
        }
      } catch {
        // 光标坐标不可用时回退宿主顶部位置。
      }
    }

    const host = containerRef.current
    if (host) {
      const rect = host.getBoundingClientRect()
      return computeViewportMenuPosition({
        left: rect.left,
        top: Math.max(64, rect.top),
        bottom: Math.max(64, rect.top) + 32,
      })
    }
    return { top: 72, left: 16 }
  }, [editor])

  const openOrToggleInsertMenu = useCallback(
    (anchorEl?: HTMLElement | null) => {
      insertAnchorRef.current = anchorEl ?? null
      setSlashState(null)
      setManualInsertPos(prev => (prev ? null : resolveManualInsertPosition(anchorEl)))
    },
    [resolveManualInsertPosition],
  )

  useEffect(() => {
    if (!manualInsertOpen && !slashState) return

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (slashMenuRef.current?.contains(target)) return
      if (insertAnchorRef.current?.contains(target)) return
      setManualInsertPos(null)
      setSlashState(null)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && manualInsertOpen) {
        event.preventDefault()
        setManualInsertPos(null)
      }
    }

    const onScroll = (event: Event) => {
      const target = event.target as Node | null
      if (target && slashMenuRef.current?.contains(target)) return
      setManualInsertPos(null)
      if (slashStateRef.current) setSlashState(null)
    }

    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [manualInsertOpen, slashState])

  const refreshEditorUi = useCallback(() => {
    if (!editor || editor.isDestroyed) return

    const match = getTiptapSlashMatch(editor.state)
    const host = containerRef.current
    if (!match || !host) {
      setSlashState(null)
      return
    }
    setManualInsertPos(null)
    let coords: { left: number; top: number; bottom: number } | null = null
    try {
      coords = editor.view.coordsAtPos(match.to)
    } catch {
      coords = null
    }
    const pos = coords
      ? computeViewportMenuPosition(coords)
      : computeViewportMenuPosition({
          left: host.getBoundingClientRect().left + 12,
          top: 72,
          bottom: 96,
        })
    setSlashState({
      from: match.from,
      to: match.to,
      query: match.query,
      top: pos.top,
      left: pos.left,
    })
  }, [editor])

  useEffect(() => {
    if (!editor) return
    const onSelectionOrTransaction = () => {
      refreshEditorUi()
    }
    editor.on('selectionUpdate', onSelectionOrTransaction)
    editor.on('update', onSelectionOrTransaction)
    const onFocus = () => setEditorFocused(true)
    const onBlur = () => setEditorFocused(false)
    editor.on('focus', onFocus)
    editor.on('blur', onBlur)
    return () => {
      editor.off('selectionUpdate', onSelectionOrTransaction)
      editor.off('update', onSelectionOrTransaction)
      editor.off('focus', onFocus)
      editor.off('blur', onBlur)
    }
  }, [editor, refreshEditorUi])

  // 接收来自外部（如草稿加载、AI 改写应用、历史恢复）更新时，同步文档并检测非法相对图片路径。
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    try {
      editor.view.dom.id = id
      editor.view.dom.setAttribute('aria-labelledby', labelId)
    } catch {
      // jsdom 未完成视图挂载时安全跳过
    }
    if (value !== lastEmittedMarkdownRef.current) {
      lastEmittedMarkdownRef.current = value
      const badSrc = findFirstDisallowedImageSrc(value)
      if (badSrc) notifyDisallowedImage(badSrc)
      editor.view.dispatch(
        editor.state.tr.setMeta(imageAnchorPluginKey, { type: 'clear' }).setMeta('addToHistory', false),
      )
      editor.commands.setContent(value, { contentType: 'markdown', emitUpdate: false })
    }
    window.dispatchEvent(new Event(HEADINGS_LAYOUT_EVENT))
  }, [editor, id, labelId, notifyDisallowedImage, value])

  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    try {
      editor.view.dispatch(
        editor.state.tr
          .setMeta(diffGutterPluginKey, { baseline: diffBaseline, enabled: showDiffGutter })
          .setMeta('addToHistory', false),
      )
    } catch {
      // jsdom 未完成视图挂载时安全跳过
    }
  }, [editor, diffBaseline, showDiffGutter])

  useImperativeHandle(
    ref,
    () => ({
      focus() {
        editor?.commands.focus()
      },
      toggleInsertMenu(anchorEl?: HTMLElement | null) {
        if (editor?.isEditable) openOrToggleInsertMenu(anchorEl)
      },
      prepareImageInsertion() {
        if (!editor?.isEditable || editor.isDestroyed) return null
        anchorCounterRef.current += 1
        const key = `img-${anchorCounterRef.current}`
        const initialPos = editor.state.selection.from
        editor.view.dispatch(
          editor.state.tr
            .setMeta(imageAnchorPluginKey, { type: 'set', key, pos: initialPos })
            .setMeta('addToHistory', false),
        )
        return {
          release: () => {
            if (isUnmountedRef.current || !editor || editor.isDestroyed) return
            editor.view.dispatch(
              editor.state.tr
                .setMeta(imageAnchorPluginKey, { type: 'delete', key })
                .setMeta('addToHistory', false),
            )
          },
          insert(markdownImage: string) {
            if (isUnmountedRef.current || !editor.isEditable || editor.isDestroyed) return false
            const map = imageAnchorPluginKey.getState(editor.state)
            const pos = map?.get(key)
            if (pos === undefined) return false

            editor.view.dispatch(
              editor.state.tr
                .setMeta(imageAnchorPluginKey, { type: 'delete', key })
                .setMeta('addToHistory', false),
            )

            const parsed = parseMarkdownImageToken(markdownImage)
            if (parsed) {
              const $pos = editor.state.doc.resolve(pos)
              const beforeChar = $pos.parentOffset > 0
                ? $pos.parent.textBetween($pos.parentOffset - 1, $pos.parentOffset)
                : ''
              const afterChar = $pos.parentOffset < $pos.parent.content.size
                ? $pos.parent.textBetween($pos.parentOffset, $pos.parentOffset + 1)
                : ''
              const nodes: Array<{ type: string; attrs?: Record<string, unknown>; text?: string }> = []
              if (beforeChar && !/\s/u.test(beforeChar)) {
                nodes.push({ type: 'text', text: ' ' })
              }
              nodes.push({
                type: 'image',
                attrs: { src: parsed.src, alt: parsed.alt },
              })
              if (afterChar && !/\s/u.test(afterChar)) {
                nodes.push({ type: 'text', text: ' ' })
              }
              editor
                .chain()
                .focus()
                .insertContentAt(pos, nodes)
                .run()
            } else {
              editor.chain().focus().insertContentAt(pos, markdownImage).run()
            }
            return true
          },
        }
      },
    }),
    [editor, openOrToggleInsertMenu],
  )

  function applySlashItem(item: TiptapSlashCommandItem) {
    if (!editor) return
    const active = slashState
    item.execute(editor, active ? { from: active.from, to: active.to } : undefined)
    setSlashState(null)
    setManualInsertPos(null)
  }

  function applyLinkFromBubble() {
    if (!editor) return
    const trimmed = linkHref.trim()
    if (!trimmed) {
      editor.chain().focus().unsetLink().run()
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: trimmed }).run()
    }
    setLinkInputOpen(false)
  }

  function wrapSelectionAsInlineMath() {
    if (!editor) return
    const { from, to, empty } = editor.state.selection
    if (empty) return
    const selectedText = editor.state.doc.textBetween(from, to, ' ').trim()
    if (!selectedText) return
    editor
      .chain()
      .focus()
      .deleteRange({ from, to })
      .insertInlineMath({ latex: selectedText, pos: from })
      .run()
  }

  function applyMathEdit() {
    if (!editor || !mathTarget) return
    const latex = mathTarget.latex.trim()
    if (!latex) {
      if (mathTarget.kind === 'inlineMath') {
        editor.chain().focus().deleteInlineMath({ pos: mathTarget.pos }).run()
      } else {
        editor.chain().focus().deleteBlockMath({ pos: mathTarget.pos }).run()
      }
    } else if (mathTarget.kind === 'inlineMath') {
      editor.chain().focus().updateInlineMath({ latex, pos: mathTarget.pos }).run()
    } else {
      editor.chain().focus().updateBlockMath({ latex, pos: mathTarget.pos }).run()
    }
    setMathTarget(null)
  }

  function deleteMathNode() {
    if (!editor || !mathTarget) return
    if (mathTarget.kind === 'inlineMath') {
      editor.chain().focus().deleteInlineMath({ pos: mathTarget.pos }).run()
    } else {
      editor.chain().focus().deleteBlockMath({ pos: mathTarget.pos }).run()
    }
    setMathTarget(null)
  }

  function applyFootnoteEdit() {
    if (!editor || !footnoteTarget) return
    const nextId = footnoteTarget.identifier.replace(/[^a-zA-Z0-9_-]/g, '') || '1'
    const nextBody = footnoteTarget.body.trim()
    const { state, view } = editor
    const { schema } = state
    const tr = state.tr

    const refNode = tr.doc.nodeAt(footnoteTarget.refPos)
    if (refNode && refNode.type.name === 'footnoteRef' && String(refNode.attrs.identifier ?? '') !== nextId) {
      tr.setNodeMarkup(footnoteTarget.refPos, undefined, { ...refNode.attrs, identifier: nextId })
    }

    // 寻找对应脚注定义：优先复用原标识符（当仅此一处引用被改名时同步更名），否则匹配目标标识符
    let targetDefPos: number | null = null
    let targetDefOldText = ''
    let otherRefsUsingOriginal = false
    if (nextId !== footnoteTarget.originalIdentifier) {
      tr.doc.descendants((node, pos) => {
        if (
          node.type.name === 'footnoteRef'
          && pos !== footnoteTarget.refPos
          && String(node.attrs.identifier ?? '') === footnoteTarget.originalIdentifier
        ) {
          otherRefsUsingOriginal = true
          return false
        }
        return undefined
      })
    }

    tr.doc.descendants((node, pos) => {
      if (node.type.name !== 'footnoteDefinition') return undefined
      const idAttr = String(node.attrs.identifier ?? '')
      if (idAttr === nextId) {
        targetDefPos = pos
        targetDefOldText = node.textContent
        return false
      }
      if (!otherRefsUsingOriginal && idAttr === footnoteTarget.originalIdentifier && targetDefPos === null) {
        targetDefPos = pos
        targetDefOldText = node.textContent
      }
      return undefined
    })

    const paragraphType = schema.nodes.paragraph
    const defType = schema.nodes.footnoteDefinition
    if (targetDefPos !== null && paragraphType) {
      const defNode = tr.doc.nodeAt(targetDefPos)
      if (defNode && defNode.type.name === 'footnoteDefinition') {
        if (String(defNode.attrs.identifier ?? '') !== nextId) {
          tr.setNodeMarkup(targetDefPos, undefined, { ...defNode.attrs, identifier: nextId })
        }
        if (targetDefOldText.trim() !== nextBody) {
          const para = nextBody ? paragraphType.create(null, schema.text(nextBody)) : paragraphType.create()
          tr.replaceWith(targetDefPos + 1, targetDefPos + defNode.nodeSize - 1, para)
        }
      }
    } else if (nextBody && defType && paragraphType) {
      const newDef = defType.create(
        { identifier: nextId },
        paragraphType.create(null, schema.text(nextBody)),
      )
      tr.insert(tr.doc.content.size, newDef)
    }

    if (tr.docChanged) {
      view.dispatch(tr.scrollIntoView())
    }
    view.focus()
    setFootnoteTarget(null)
  }

  function deleteFootnoteRef() {
    if (!editor || !footnoteTarget) return
    const { state, view } = editor
    const refNode = state.doc.nodeAt(footnoteTarget.refPos)
    if (refNode && refNode.type.name === 'footnoteRef') {
      view.dispatch(state.tr.delete(footnoteTarget.refPos, footnoteTarget.refPos + refNode.nodeSize))
      view.focus()
    }
    setFootnoteTarget(null)
  }

  const isInline = variant === 'inline' || chromeless
  const showSlashMenu = (slashState !== null || manualInsertOpen) && filteredSlashCommands.length > 0

  function appendTrailingParagraph() {
    if (!editor || editor.isDestroyed) return
    const endPos = editor.state.doc.content.size
    editor
      .chain()
      .focus()
      .insertContentAt(endPos, { type: 'paragraph' })
      .setTextSelection(endPos + 1)
      .run()
  }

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
      {!chromeless && (
        <div
          role="toolbar"
          aria-label={t.editor.toolbarLabel}
          className={cn(
            'sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-background/95 py-1.5 backdrop-blur-sm',
            isInline ? 'mb-4 border-b border-border/80' : 'rounded-t-xl border-b border-border px-3',
          )}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-pressed={manualInsertOpen}
              onClick={event => openOrToggleInsertMenu(event.currentTarget)}
              aria-expanded={manualInsertOpen}
            >
              <PlusIcon />
              {t.editor.insertBlock}
            </Button>

            {toolbarSlot && (
              <>
                <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-border" />
                {toolbarSlot}
              </>
            )}
          </div>
        </div>
      )}

      {editable && editor && (
        <>
          <BubbleMenu
            pluginKey="atomicNodeBubbleMenu"
            editor={editor}
            updateDelay={50}
            options={{ placement: 'top', offset: 6 }}
            shouldShow={({ editor: activeEditor, state }) => {
              if (!activeEditor.isEditable || isCompactTouchViewport()) return false
              const sel = state.selection as { node?: { type?: { name?: string } } }
              const nodeName = sel.node?.type?.name
              return nodeName === 'image' || nodeName === 'horizontalRule'
            }}
          >
            {(() => {
              const sel = editor.state.selection as { node?: { type?: { name?: string }; attrs?: Record<string, unknown> } }
              const isImage = sel.node?.type?.name === 'image'
              const currentAlt = String(sel.node?.attrs?.alt ?? '')
              return (
                <div
                  role="toolbar"
                  aria-label={isImage ? t.editor.imageBlock : t.editor.divider}
                  className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-popover p-1 text-xs text-popover-foreground shadow-lg"
                >
                  {isImage && (
                    <Input
                      aria-label={t.editor.imageAltLabel}
                      value={currentAlt}
                      onChange={event =>
                        editor.chain().updateAttributes('image', { alt: event.target.value }).run()
                      }
                      placeholder={t.editor.imageAltPlaceholder}
                      className="h-7 w-40 text-xs"
                    />
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                    onClick={() => editor.chain().focus().deleteSelection().run()}
                  >
                    <Trash2Icon />
                    {t.editor.deleteBlock}
                  </Button>
                </div>
              )
            })()}
          </BubbleMenu>

          <BubbleMenu
            pluginKey="tableBubbleMenu"
            editor={editor}
            updateDelay={50}
            options={{ placement: 'top-start', offset: 6 }}
            getReferencedVirtualElement={() => {
              if (!editor || editor.isDestroyed) return null
              try {
                const domInfo = editor.view.domAtPos(editor.state.selection.from)
                const node = domInfo.node
                const element = node instanceof HTMLElement ? node : node.parentElement
                const tableEl = element?.closest('table') ?? element?.closest('.tableWrapper')
                if (!tableEl) return null
                return {
                  getBoundingClientRect: () => tableEl.getBoundingClientRect(),
                  getClientRects: () => tableEl.getClientRects(),
                }
              } catch {
                return null
              }
            }}
            shouldShow={({ editor: activeEditor, state }) => {
              if (!activeEditor.isEditable || isCompactTouchViewport()) return false
              if (!activeEditor.isActive('table')) return false
              return state.selection.empty || '$anchorCell' in state.selection
            }}
          >
            <div
              role="toolbar"
              aria-label={t.editor.tableToolbarLabel}
              className="flex flex-wrap items-center gap-0.5 rounded-xl border border-border bg-popover p-1 text-xs text-popover-foreground shadow-lg"
            >
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={t.editor.addRow}
                title={t.editor.addRow}
                className="h-7 px-2 text-xs"
                onClick={() => addRowAfterSmart(editor)}
              >
                <PlusIcon />
                {t.editor.rowShort}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={t.editor.deleteRow}
                title={t.editor.deleteRow}
                className="h-7 px-2 text-xs"
                onClick={() => deleteRowSmart(editor)}
              >
                <MinusIcon />
                {t.editor.rowShort}
              </Button>
              <span aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-border" />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={t.editor.addColumn}
                title={t.editor.addColumn}
                className="h-7 px-2 text-xs"
                onClick={() => addColumnAfterSmart(editor)}
              >
                <PlusIcon />
                {t.editor.colShort}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={t.editor.deleteColumn}
                title={t.editor.deleteColumn}
                className="h-7 px-2 text-xs"
                onClick={() => deleteColumnSmart(editor)}
              >
                <MinusIcon />
                {t.editor.colShort}
              </Button>
              <span aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-border" />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                onClick={() => editor.chain().focus().deleteTable().run()}
              >
                <Trash2Icon />
                {t.editor.deleteTable}
              </Button>
            </div>
          </BubbleMenu>

          <BubbleMenu
            pluginKey="textBubbleMenu"
            editor={editor}
            options={{ placement: 'top', offset: 8 }}
            shouldShow={({ editor: activeEditor, state }) => {
              if (!activeEditor.isEditable || isCompactTouchViewport()) return false
              if (state.selection.empty || '$anchorCell' in state.selection) return false
              if (activeEditor.isActive('codeBlock')) return false
              return true
            }}
          >
          <div className="flex flex-wrap items-center gap-0.5 rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg">
            {linkInputOpen ? (
              <div className="flex items-center gap-1 px-1">
                <Input
                  value={linkHref}
                  onChange={event => setLinkHref(event.target.value)}
                  onKeyDown={event => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      applyLinkFromBubble()
                    } else if (event.key === 'Escape') {
                      event.preventDefault()
                      setLinkInputOpen(false)
                    }
                  }}
                  placeholder={t.editor.linkPlaceholder}
                  className="h-8 w-44 text-sm"
                />
                <Button type="button" size="sm" onClick={applyLinkFromBubble}>
                  <CheckIcon />
                  {t.editor.applyBtn}
                </Button>
                {editor.isActive('link') && (
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t.editor.removeLink}
                    onClick={() => {
                      editor.chain().focus().unsetLink().run()
                      setLinkInputOpen(false)
                    }}
                  >
                    <Link2OffIcon />
                  </Button>
                )}
              </div>
            ) : (
              <>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-pressed={editor.isActive('heading', { level: 2 })}
                  aria-label={t.editor.heading2}
                  title={t.editor.heading2}
                  onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                >
                  <Heading2Icon />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-pressed={editor.isActive('heading', { level: 3 })}
                  aria-label={t.editor.heading3}
                  title={t.editor.heading3}
                  onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
                >
                  <Heading3Icon />
                </Button>
                <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-border" />
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-pressed={editor.isActive('bold')}
                  aria-label={t.editor.bold}
                  title={`${t.editor.bold} (Ctrl+B)`}
                  onClick={() => editor.chain().focus().toggleBold().run()}
                >
                  <BoldIcon />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-pressed={editor.isActive('italic')}
                  aria-label={t.editor.italic}
                  title={`${t.editor.italic} (Ctrl+I)`}
                  onClick={() => editor.chain().focus().toggleItalic().run()}
                >
                  <ItalicIcon />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-pressed={editor.isActive('strike')}
                  aria-label={t.editor.strikethrough}
                  title={t.editor.strikethrough}
                  onClick={() => editor.chain().focus().toggleStrike().run()}
                >
                  <StrikethroughIcon />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-pressed={editor.isActive('code')}
                  aria-label={t.editor.inlineCode}
                  title={`${t.editor.inlineCode} (Ctrl+E)`}
                  onClick={() => editor.chain().focus().toggleCode().run()}
                >
                  <CodeIcon />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-pressed={editor.isActive('link')}
                  aria-label={t.editor.link}
                  title={t.editor.link}
                  onClick={() => {
                    const currentHref = String(editor.getAttributes('link').href ?? '')
                    setLinkHref(currentHref)
                    setLinkInputOpen(true)
                  }}
                >
                  <Link2Icon />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t.editor.mathBlock}
                  title="$$"
                  onClick={wrapSelectionAsInlineMath}
                >
                  <SigmaIcon />
                </Button>
                <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-border" />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 gap-1 px-2 text-xs font-medium text-foreground"
                  aria-label={t.editor.askAi}
                  title={t.editor.askAi}
                  onClick={() => {
                    const { from, to } = editor.state.selection
                    const selectedText = editor.state.doc.textBetween(from, to, '\n').trim()
                    if (!selectedText) return
                    requestAgentInlineAsk({
                      postId: getCurrentLiveWritingContext()?.id ?? null,
                      selectedText,
                    })
                  }}
                >
                  <SparklesIcon className="size-3.5" aria-hidden="true" />
                  <span>{t.editor.askAi}</span>
                </Button>
              </>
            )}
          </div>
          </BubbleMenu>
        </>
      )}

      {editable && editor && (
        <>
          <DesktopBlockHandle
            editor={editor}
            containerRef={containerRef}
            onOpenInsertMenu={anchor => openOrToggleInsertMenu(anchor)}
          />
          <MobileKeyboardToolbar
            editor={editor}
            focused={editorFocused && isCompactTouchViewport()}
            onOpenInsertMenu={anchor => openOrToggleInsertMenu(anchor)}
            onWrapInlineMath={wrapSelectionAsInlineMath}
          />
        </>
      )}

      <div
        className={cn(!isInline && 'px-4 py-4')}
        onMouseDown={event => {
          if (!editor?.isEditable || editor.isDestroyed) return
          // 弹窗通过 Portal 挂在正文外，鼠标事件仍会沿 React 树冒泡。
          if (!(event.target instanceof Element) || !event.currentTarget.contains(event.target)) return
          if (event.target.closest('.ProseMirror')) return
          const lastChild = editor.state.doc.lastChild
          if (lastChild && lastChild.type.name !== 'paragraph') {
            event.preventDefault()
            appendTrailingParagraph()
          }
        }}
      >
        <EditorMode value={editable}>
          <MermaidSvgCache value={mermaidSvgs}>
            <EditorContent editor={editor} />
          </MermaidSvgCache>
        </EditorMode>
      </div>

      {editable && mathTarget && (
        <div
          ref={mathPopoverRef}
          role="dialog"
          aria-label={t.editor.editMathTitle}
          style={{ top: mathTarget.top, left: mathTarget.left }}
          className="fixed z-50 w-[min(26rem,calc(100vw-24px))] space-y-2 rounded-xl border border-border bg-popover p-2.5 text-xs text-popover-foreground shadow-lg"
        >
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={`${id}-math-input`} className="font-medium text-foreground">
              {t.editor.editMathTitle}
            </label>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={t.common.delete}
              title={t.editor.deleteBlock}
              className="size-6 text-destructive hover:text-destructive"
              onClick={deleteMathNode}
            >
              <Trash2Icon className="size-3.5" />
            </Button>
          </div>
          <div className="flex items-center gap-1.5">
            <Input
              ref={mathInputRef}
              id={`${id}-math-input`}
              value={mathTarget.latex}
              onChange={event => setMathTarget(prev => (prev ? { ...prev, latex: event.target.value } : null))}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  applyMathEdit()
                } else if (event.key === 'Escape') {
                  event.preventDefault()
                  setMathTarget(null)
                }
              }}
              placeholder={t.editor.latexPlaceholder}
              className="h-8 min-w-0 flex-1 font-mono text-xs"
            />
            <Button type="button" size="sm" onClick={applyMathEdit}>
              <CheckIcon />
              {t.editor.applyBtn}
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={t.editor.cancelBtn}
              onClick={() => setMathTarget(null)}
            >
              <XIcon />
            </Button>
          </div>
        </div>
      )}

      {editable && footnoteTarget && (
        <div
          ref={footnotePopoverRef}
          role="dialog"
          aria-label={t.editor.editFootnoteTitle}
          style={{ top: footnoteTarget.top, left: footnoteTarget.left }}
          className="fixed z-50 w-[min(26rem,calc(100vw-24px))] space-y-2 rounded-xl border border-border bg-popover p-2.5 text-xs text-popover-foreground shadow-lg"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-foreground">{t.editor.editFootnoteTitle}</span>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={t.common.delete}
              title={t.common.delete}
              className="size-6 text-destructive hover:text-destructive"
              onClick={deleteFootnoteRef}
            >
              <Trash2Icon className="size-3.5" />
            </Button>
          </div>
          <div className="flex items-center gap-1.5">
            <label htmlFor={`${id}-fn-id`} className="shrink-0 font-mono text-muted-foreground">
              {t.editor.footnoteIdLabel}
            </label>
            <Input
              id={`${id}-fn-id`}
              value={footnoteTarget.identifier}
              onChange={event =>
                setFootnoteTarget(prev => (prev ? { ...prev, identifier: event.target.value } : null))
              }
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  applyFootnoteEdit()
                } else if (event.key === 'Escape') {
                  event.preventDefault()
                  setFootnoteTarget(null)
                }
              }}
              className="h-8 w-24 shrink-0 font-mono text-xs"
            />
            <Input
              ref={footnoteBodyInputRef}
              id={`${id}-fn-body`}
              aria-label={t.editor.footnoteBodyPlaceholder}
              value={footnoteTarget.body}
              onChange={event =>
                setFootnoteTarget(prev => (prev ? { ...prev, body: event.target.value } : null))
              }
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  applyFootnoteEdit()
                } else if (event.key === 'Escape') {
                  event.preventDefault()
                  setFootnoteTarget(null)
                }
              }}
              placeholder={t.editor.footnoteBodyPlaceholder}
              className="h-8 min-w-0 flex-1 text-xs"
            />
            <Button type="button" size="sm" onClick={applyFootnoteEdit}>
              <CheckIcon />
              {t.editor.applyBtn}
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={t.editor.cancelBtn}
              onClick={() => setFootnoteTarget(null)}
            >
              <XIcon />
            </Button>
          </div>
        </div>
      )}

      {editable && showSlashMenu && (
        <div
          ref={slashMenuRef}
          role="listbox"
          aria-label={t.editor.slashMenuLabel}
          style={{
            top: slashState ? slashState.top : (manualInsertPos?.top ?? 72),
            left: slashState ? slashState.left : (manualInsertPos?.left ?? 16),
          }}
          className="fixed z-50 max-h-72 w-64 overflow-y-auto rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg"
        >
          {filteredSlashCommands.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={idx === slashIndex}
              onMouseEnter={() => setSlashIndex(idx)}
              onMouseDown={event => {
                event.preventDefault()
                applySlashItem(item)
              }}
              className={cn(
                'flex w-full cursor-pointer select-none items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors',
                idx === slashIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60',
              )}
            >
              <span>{item.label}</span>
              <code className="text-xs text-muted-foreground">{item.hint}</code>
            </button>
          ))}
        </div>
      )}

      {statusSlot ?? (!chromeless && (
        <p className={cn('text-xs text-muted-foreground', isInline ? 'pt-3' : 'border-t border-border/60 px-3 py-2')}>
          {t.editor.slashHint}
        </p>
      ))}
    </div>
  )
})
