'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Editor } from '@tiptap/core'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyIcon,
  GripVerticalIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import {
  deleteTopLevelBlock,
  duplicateTopLevelBlock,
  insertParagraphBelowTopLevelBlock,
  listTopLevelBlocks,
  moveTopLevelBlock,
} from './block-operations'

type HoveredBlock = {
  index: number
  top: number
  count: number
}

type DragState = {
  fromIndex: number
  dropGapIndex: number
  indicatorTop: number
}

type BlockHandleProps = {
  editor: Editor
  containerRef: RefObject<HTMLDivElement | null>
  onOpenInsertMenu: (anchorEl: HTMLElement) => void
}

const DRAG_THRESHOLD_PX = 5

/**
 * 以 ProseMirror 文档顶级块为唯一数据源解析每个真实块的 DOM 元素，
 * 彻底跳过 TiptapDiffGutter 删除红线（Decoration.widget）等非节点挂件，避免下标错位。
 */
export function resolveTopLevelBlockDomEntries(
  editor: Editor,
): Array<{ index: number; element: HTMLElement }> {
  if (editor.isDestroyed) return []
  const blocks = listTopLevelBlocks(editor.state.doc)
  const entries: Array<{ index: number; element: HTMLElement }> = []
  for (const block of blocks) {
    try {
      const dom = editor.view.nodeDOM(block.pos)
      if (dom instanceof HTMLElement) {
        entries.push({ index: block.index, element: dom })
      }
    } catch {
      // 忽略尚未挂载的临时节点
    }
  }
  return entries
}

/**
 * 桌面端左侧块手柄（Notion 风格）：
 * - 鼠标悬停任意顶级块时在左槽浮现 `+`（下方插入块）与 `⋮⋮`（单击菜单 / 按住拖动重排）；
 * - 拖拽基于顶级块索引与单次原子 ProseMirror 事务，兼容代码块、Mermaid、表格、公式块、提示卡片与图片。
 */
export function DesktopBlockHandle({ editor, containerRef, onOpenInsertMenu }: BlockHandleProps) {
  const { t } = useI18n()
  const [hovered, setHovered] = useState<HoveredBlock | null>(null)
  const [menuOpenIndex, setMenuOpenIndex] = useState<number | null>(null)
  const [dragState, setDragState] = useState<DragState | null>(null)

  const handleRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuOpenIndexRef = useRef(menuOpenIndex)
  const dragStateRef = useRef(dragState)

  useEffect(() => {
    menuOpenIndexRef.current = menuOpenIndex
  }, [menuOpenIndex])

  useEffect(() => {
    dragStateRef.current = dragState
  }, [dragState])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    function findBlockAtClientY(clientY: number): HoveredBlock | null {
      if (!editor || editor.isDestroyed || !container) return null
      const entries = resolveTopLevelBlockDomEntries(editor)
      if (entries.length === 0) return null

      const containerRect = container.getBoundingClientRect()
      let bestIndex = -1
      let bestDist = Infinity
      let bestTop = 0

      for (const entry of entries) {
        const rect = entry.element.getBoundingClientRect()
        if (rect.height === 0) continue
        if (clientY >= rect.top - 4 && clientY <= rect.bottom + 4) {
          bestIndex = entry.index
          bestTop = rect.top - containerRect.top
          break
        }
        const center = (rect.top + rect.bottom) / 2
        const dist = Math.abs(clientY - center)
        if (dist < bestDist) {
          bestDist = dist
          bestIndex = entry.index
          bestTop = rect.top - containerRect.top
        }
      }

      if (bestIndex < 0) return null
      return { index: bestIndex, top: Math.max(0, bestTop), count: entries.length }
    }

    function handleMouseMove(event: MouseEvent) {
      if (dragStateRef.current || menuOpenIndexRef.current !== null) return
      if (!container) return
      const rect = container.getBoundingClientRect()
      // 允许鼠标向左延伸至手柄槽位（最多 72px）而不隐藏手柄
      const withinHorizontal = event.clientX >= rect.left - 72 && event.clientX <= rect.right + 16
      const withinVertical = event.clientY >= rect.top - 8 && event.clientY <= rect.bottom + 8
      if (!withinHorizontal || !withinVertical) {
        setHovered(null)
        return
      }
      const next = findBlockAtClientY(event.clientY)
      setHovered(prev => {
        if (!next) return null
        if (prev && prev.index === next.index && Math.abs(prev.top - next.top) < 1 && prev.count === next.count) {
          return prev
        }
        return next
      })
    }

    function handleMouseLeave(event: MouseEvent) {
      if (dragStateRef.current || menuOpenIndexRef.current !== null) return
      const related = event.relatedTarget as Node | null
      if (related && (handleRef.current?.contains(related) || menuRef.current?.contains(related))) {
        return
      }
      setHovered(null)
    }

    window.addEventListener('mousemove', handleMouseMove, { passive: true })
    container.addEventListener('mouseleave', handleMouseLeave)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      container.removeEventListener('mouseleave', handleMouseLeave)
    }
  }, [containerRef, editor])

  useEffect(() => {
    if (menuOpenIndex === null) return
    function handleOutsideDown(event: MouseEvent) {
      const target = event.target as Node | null
      if (target && (menuRef.current?.contains(target) || handleRef.current?.contains(target))) {
        return
      }
      setMenuOpenIndex(null)
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpenIndex(null)
    }
    document.addEventListener('mousedown', handleOutsideDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleOutsideDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpenIndex])

  function startHandlePointerDown(event: React.PointerEvent<HTMLButtonElement>, blockIndex: number) {
    if (event.button !== 0 || editor.isDestroyed) return
    event.preventDefault()

    const startX = event.clientX
    const startY = event.clientY
    let dragging = false

    const computeGap = (clientY: number): { gapIndex: number; indicatorTop: number } | null => {
      const container = containerRef.current
      if (!container || editor.isDestroyed) return null
      const entries = resolveTopLevelBlockDomEntries(editor)
      if (entries.length === 0) return null
      const containerRect = container.getBoundingClientRect()

      let gapIndex = entries[entries.length - 1].index + 1
      let indicatorTop =
        entries[entries.length - 1].element.getBoundingClientRect().bottom - containerRect.top

      for (const entry of entries) {
        const rect = entry.element.getBoundingClientRect()
        const mid = (rect.top + rect.bottom) / 2
        if (clientY < mid) {
          gapIndex = entry.index
          indicatorTop = rect.top - containerRect.top - 2
          break
        }
      }
      return { gapIndex, indicatorTop }
    }

    function handlePointerMove(moveEvent: PointerEvent) {
      const dx = moveEvent.clientX - startX
      const dy = moveEvent.clientY - startY
      if (!dragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
        dragging = true
        setMenuOpenIndex(null)
      }
      if (!dragging) return
      const gap = computeGap(moveEvent.clientY)
      if (gap) {
        setDragState({
          fromIndex: blockIndex,
          dropGapIndex: gap.gapIndex,
          indicatorTop: gap.indicatorTop,
        })
      }
    }

    function handlePointerUp() {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)

      if (dragging) {
        const finalDrag = dragStateRef.current
        setDragState(null)
        if (finalDrag) {
          moveTopLevelBlock(editor, finalDrag.fromIndex, finalDrag.dropGapIndex)
        }
        setHovered(null)
      } else {
        setMenuOpenIndex(current => (current === blockIndex ? null : blockIndex))
      }
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
  }

  const activeBlock = hovered
  const totalBlocks = editor.isDestroyed ? 0 : listTopLevelBlocks(editor.state.doc).length
  const menuBlockIndex = menuOpenIndex

  return (
    <>
      {activeBlock && editor.isEditable && (
        <div
          ref={handleRef}
          style={{ top: activeBlock.top }}
          className={cn(
            'absolute -left-13 z-20 hidden items-center gap-0.5 pt-0.5 transition-opacity md:flex',
            dragState ? 'opacity-100' : 'opacity-70 hover:opacity-100',
          )}
        >
          <button
            type="button"
            aria-label={t.editor.insertBlockBelow}
            title={t.editor.insertBlockBelow}
            onMouseDown={event => event.preventDefault()}
            onClick={event => {
              setMenuOpenIndex(null)
              insertParagraphBelowTopLevelBlock(editor, activeBlock.index)
              onOpenInsertMenu(event.currentTarget)
            }}
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={t.editor.blockHandleLabel}
            title={t.editor.blockHandleLabel}
            aria-expanded={menuBlockIndex === activeBlock.index}
            onPointerDown={event => startHandlePointerDown(event, activeBlock.index)}
            className="inline-flex size-6 cursor-grab items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:cursor-grabbing focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <GripVerticalIcon className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {menuBlockIndex !== null && activeBlock && editor.isEditable && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={t.editor.blockHandleLabel}
          style={{ top: activeBlock.top + 28 }}
          className="absolute -left-13 z-30 hidden w-44 rounded-xl border border-border bg-popover p-1 text-xs text-popover-foreground shadow-lg md:block"
        >
          <button
            type="button"
            role="menuitem"
            onClick={event => {
              const anchor = event.currentTarget
              setMenuOpenIndex(null)
              insertParagraphBelowTopLevelBlock(editor, menuBlockIndex)
              onOpenInsertMenu(anchor)
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            <PlusIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>{t.editor.insertBlockBelow}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              duplicateTopLevelBlock(editor, menuBlockIndex)
              setMenuOpenIndex(null)
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            <CopyIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>{t.editor.duplicateBlock}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={menuBlockIndex <= 0}
            onClick={() => {
              moveTopLevelBlock(editor, menuBlockIndex, menuBlockIndex - 1)
              setMenuOpenIndex(null)
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowUpIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>{t.editor.moveBlockUp}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={menuBlockIndex >= totalBlocks - 1}
            onClick={() => {
              moveTopLevelBlock(editor, menuBlockIndex, menuBlockIndex + 2)
              setMenuOpenIndex(null)
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowDownIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>{t.editor.moveBlockDown}</span>
          </button>
          <div role="separator" className="my-1 h-px bg-border" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              deleteTopLevelBlock(editor, menuBlockIndex)
              setMenuOpenIndex(null)
              setHovered(null)
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-destructive transition-colors hover:bg-destructive/10"
          >
            <Trash2Icon className="size-3.5" aria-hidden="true" />
            <span>{t.editor.deleteBlock}</span>
          </button>
        </div>
      )}

      {dragState && (
        <div
          aria-hidden="true"
          style={{ top: dragState.indicatorTop }}
          className="pointer-events-none absolute inset-x-0 z-30 flex items-center"
        >
          <span className="size-2 -ml-1 rounded-full bg-primary" />
          <span className="h-0.5 flex-1 rounded-full bg-primary" />
        </div>
      )}
    </>
  )
}
