'use client'

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDownIcon } from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { MarkdownHeading } from '../headings'

type TableOfContentsProps = {
  headings: MarkdownHeading[]
  variant: 'sidebar' | 'inline'
}

// 目标标题使用 scroll-margin-top: var(--anchor-top)（5rem）。触发线略低于它，确保点击跳转后立即高亮。
const DEFAULT_ACTIVATION_OFFSET_PX = 96

function getActivationOffsetPx() {
  if (typeof window === 'undefined') return DEFAULT_ACTIVATION_OFFSET_PX
  const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
  if (!Number.isFinite(rootFontSize) || rootFontSize <= 0) return DEFAULT_ACTIVATION_OFFSET_PX
  // 5rem（--anchor-top）再加 1rem 容差，容许子像素与字体微差。
  return rootFontSize * 6
}

export function pickActiveHeadingId(headings: MarkdownHeading[]): string | null {
  if (headings.length === 0 || typeof document === 'undefined') return null

  const offset = getActivationOffsetPx()
  let active: string | null = null

  for (const heading of headings) {
    const element = document.getElementById(heading.id)
    if (!element) continue
    const rect = element.getBoundingClientRect()
    // 跳过处于 display: none 容器内的隐藏节点（例如切换到 Markdown 源码模式时的视觉层）
    if (rect.width === 0 && rect.height === 0) continue
    if (rect.top <= offset) {
      active = heading.id
    } else {
      break
    }
  }

  // 确实滚动到了可滚动页面底部时，最后一个很短的章节可能还没跨过顶部触发线；若它已在视口内则高亮它。
  const scrollable = document.documentElement.scrollHeight > window.innerHeight
  const reachedBottom = scrollable && window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
  if (reachedBottom) {
    for (let index = headings.length - 1; index >= 0; index -= 1) {
      const element = document.getElementById(headings[index].id)
      if (!element) continue
      const rect = element.getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) continue
      if (rect.top < window.innerHeight) {
        return headings[index].id
      }
    }
  }

  return active
}

export function HeadingList({
  headings,
  activeId,
  onSelect,
}: {
  headings: MarkdownHeading[]
  activeId: string | null
  onSelect: (id: string) => void
}) {
  return (
    <ol className="border-l border-border text-sm">
      {headings.map(heading => {
        const active = activeId === heading.id
        return (
          <li
            key={heading.id}
            className={cn(
              '-ml-px border-l-2',
              active ? 'border-primary' : 'border-transparent',
            )}
          >
            <a
              href={`#${heading.id}`}
              aria-current={active ? 'location' : undefined}
              onClick={() => onSelect(heading.id)}
              className={cn(
                'block select-none rounded-r-md py-1.5 pr-2 leading-snug transition-colors outline-offset-2 outline-ring hover:bg-accent/50 hover:text-foreground focus-visible:outline-2',
                heading.depth === 3 ? 'pl-6' : 'pl-3',
                active ? 'font-medium text-accent-foreground' : 'text-muted-foreground',
              )}
            >
              {heading.text}
            </a>
          </li>
        )
      })}
    </ol>
  )
}

export const HEADINGS_LAYOUT_EVENT = 'nimora:headings-layout'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/** 监听页面滚动并返回当前视口激活的标题 id，可供侧边目录与单行吸顶条共用。 */
export function useActiveHeadingId(
  headings: MarkdownHeading[],
  options: { fallbackToFirst?: boolean } = {},
): [string | null, (id: string) => void] {
  const { fallbackToFirst = true } = options
  const [activeId, setActiveId] = useState<string | null>(() =>
    fallbackToFirst ? (headings[0]?.id ?? null) : null,
  )

  useIsomorphicLayoutEffect(() => {
    if (headings.length === 0) return

    let frame = 0
    const sync = () => {
      frame = 0
      const next = pickActiveHeadingId(headings)
      setActiveId(next ?? (fallbackToFirst ? (headings[0]?.id ?? null) : null))
    }
    const schedule = () => {
      if (frame !== 0) return
      frame = window.requestAnimationFrame(sync)
    }

    sync()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule, { passive: true })
    window.addEventListener('hashchange', schedule)
    window.addEventListener(HEADINGS_LAYOUT_EVENT, sync)

    return () => {
      if (frame !== 0) window.cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('hashchange', schedule)
      window.removeEventListener(HEADINGS_LAYOUT_EVENT, sync)
    }
  }, [fallbackToFirst, headings])

  return [headings.length === 0 ? null : activeId, setActiveId]
}

/** 文章目录：宽屏停靠在阅读辅栏随滚动高亮当前章节，窄屏折叠在正文上方。 */
export function TableOfContents({ headings, variant }: TableOfContentsProps) {
  const { t } = useI18n()
  const [activeId, setActiveId] = useActiveHeadingId(headings)
  const detailsRef = useRef<HTMLDetailsElement>(null)

  if (headings.length === 0) return null

  if (variant === 'inline') {
    return (
      <details
        ref={detailsRef}
        className="group rounded-lg border border-border px-4 py-3"
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-foreground outline-offset-4 outline-ring focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
          <span>{t.blog.tableOfContents}</span>
          <ChevronDownIcon className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <nav aria-label={t.blog.tableOfContents} className="mt-3">
          <HeadingList
            headings={headings}
            activeId={activeId}
            onSelect={id => {
              setActiveId(id)
              if (detailsRef.current) detailsRef.current.open = false
            }}
          />
        </nav>
      </details>
    )
  }

  return (
    <nav aria-label={t.blog.tableOfContents}>
      <h2 className="mb-3 text-xs font-medium text-muted-foreground">{t.blog.tableOfContents}</h2>
      <HeadingList
        headings={headings}
        activeId={activeId}
        onSelect={id => setActiveId(id)}
      />
    </nav>
  )
}

type TableOfContentsDrawerProps = {
  headings: MarkdownHeading[]
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger?: ReactNode
}

/**
 * 移动端右侧文章目录抽屉：由 Dock 或吸顶章节栏按需打开，选中章节后自动收起并滚动定位。
 */
export function TableOfContentsDrawer({
  headings,
  open,
  onOpenChange,
  trigger,
}: TableOfContentsDrawerProps) {
  const { t } = useI18n()
  const [activeId, setActiveId] = useActiveHeadingId(headings)

  if (headings.length === 0) return null

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {trigger && <SheetTrigger asChild>{trigger}</SheetTrigger>}
      <SheetContent
        side="right"
        aria-describedby={undefined}
        className="w-[min(86vw,22rem)] gap-0 p-0"
      >
        <div className="border-b border-border px-4 py-3.5 pr-12">
          <SheetTitle className="text-sm font-medium">
            {t.blog.tableOfContents}
          </SheetTitle>
        </div>
        <nav
          aria-label={t.blog.tableOfContents}
          className="flex-1 overflow-y-auto px-4 py-4"
        >
          <HeadingList
            headings={headings}
            activeId={activeId}
            onSelect={id => {
              setActiveId(id)
              onOpenChange(false)
              window.requestAnimationFrame(() => {
                document
                  .getElementById(id)
                  ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
              })
            }}
          />
        </nav>
      </SheetContent>
    </Sheet>
  )
}
