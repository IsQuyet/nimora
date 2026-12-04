'use client'

import { useEffect, useLayoutEffect, useState, type ReactNode, type RefObject } from 'react'
import { ChevronDownIcon } from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { MarkdownHeading } from '@/modules/markdown/headings'
import { HEADINGS_LAYOUT_EVENT, HeadingList, useActiveHeadingId } from '@/modules/markdown/ui/toc'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

type StickyPostHeaderProps = {
  title: string
  headings: MarkdownHeading[]
  sentinelRef: RefObject<HTMLElement | null>
  actions?: ReactNode
}

/**
 * 仿照 VS Code Sticky Scroll 的单行吸顶上下文栏：
 * - 当原文章标题仍在视口内时完全隐藏，零额外垂直占用；
 * - 向下滚动越过标题区后，在全站顶栏正下方固定展示单行「文章标题 / 当前章节」与高频操作；
 * - 移动端点击折叠标题栏原地向下展开文章目录（选中即滚并收起），不再占用右侧抽屉或底部胶囊空间。
 */
export function StickyPostHeader({
  title,
  headings,
  sentinelRef,
  actions,
}: StickyPostHeaderProps) {
  const { t } = useI18n()
  const [visible, setVisible] = useState(false)
  const [tocOpen, setTocOpen] = useState(false)
  const [activeId, setActiveId] = useActiveHeadingId(headings, { fallbackToFirst: false })

  useIsomorphicLayoutEffect(() => {
    const target = sentinelRef.current
    if (!target) return

    const syncFromRect = () => {
      const rect = target.getBoundingClientRect()
      if (rect.height === 0 && rect.width === 0) return
      const nextVisible = rect.bottom < 80
      setVisible(nextVisible)
      if (!nextVisible) setTocOpen(false)
    }

    // 绘制前同步求值一次，避免阅读态与就地编辑态互切时等异步 IntersectionObserver 导致吸顶栏闪烁消失。
    syncFromRect()
    window.addEventListener(HEADINGS_LAYOUT_EVENT, syncFromRect)

    if (typeof IntersectionObserver === 'undefined') {
      return () => {
        window.removeEventListener(HEADINGS_LAYOUT_EVENT, syncFromRect)
      }
    }

    const observer = new IntersectionObserver(
      entries => {
        const entry = entries[0]
        if (!entry) return
        // 当头部容器底部滚到站点固定顶栏（约 56px）上方之外时显示单行吸顶上下文条
        const nextVisible = !entry.isIntersecting && entry.boundingClientRect.bottom < 80
        setVisible(nextVisible)
        if (!nextVisible) setTocOpen(false)
      },
      { rootMargin: '-56px 0px 0px 0px', threshold: 0 },
    )

    observer.observe(target)
    return () => {
      observer.disconnect()
      window.removeEventListener(HEADINGS_LAYOUT_EVENT, syncFromRect)
    }
  }, [sentinelRef])

  // 兜底：若调用方把 StickyPostHeader 放在 sentinelRef 节点之前导致 layout 阶段 ref 尚未挂上，在 commit 后补挂监听。
  useEffect(() => {
    const target = sentinelRef.current
    if (!target || typeof IntersectionObserver === 'undefined') return

    const syncFromRect = () => {
      const rect = target.getBoundingClientRect()
      if (rect.height === 0 && rect.width === 0) return
      const nextVisible = rect.bottom < 80
      setVisible(nextVisible)
      if (!nextVisible) setTocOpen(false)
    }
    syncFromRect()
    const observer = new IntersectionObserver(
      entries => {
        const entry = entries[0]
        if (!entry) return
        const nextVisible = !entry.isIntersecting && entry.boundingClientRect.bottom < 80
        setVisible(nextVisible)
        if (!nextVisible) setTocOpen(false)
      },
      { rootMargin: '-56px 0px 0px 0px', threshold: 0 },
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [sentinelRef])

  useEffect(() => {
    if (!tocOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTocOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [tocOpen])

  if (!visible) return null

  const activeHeading = activeId ? headings.find(item => item.id === activeId) : null
  const canExpandToc = headings.length > 0

  const barTitle = (
    <div className="flex min-w-0 items-center gap-1.5 text-sm">
      <span
        className={
          activeHeading
            ? 'max-w-[46%] shrink-0 truncate font-medium text-foreground sm:max-w-[55%]'
            : 'truncate font-medium text-foreground'
        }
      >
        {title || t.posts.untitled}
      </span>
      {activeHeading && (
        <>
          <span aria-hidden="true" className="shrink-0 text-muted-foreground">/</span>
          <span className="min-w-0 flex-1 truncate text-muted-foreground">
            {activeHeading.text}
          </span>
        </>
      )}
    </div>
  )

  return (
    <div
      role="region"
      aria-label={title || t.posts.untitled}
      className="fixed inset-x-0 top-(--header-height) z-30 border-b border-border/80 bg-background/92 backdrop-blur-md"
    >
      {tocOpen && canExpandToc && (
        <div
          aria-hidden="true"
          onClick={() => setTocOpen(false)}
          className="fixed inset-x-0 bottom-0 top-(--header-height) -z-10 bg-overlay/35 md:hidden"
        />
      )}
      <div className="canvas py-1.5">
        <div className="canvas-grid">
          <div className="col-span-full flex min-h-8 items-center justify-between gap-2 sm:gap-3 md:col-span-8 lg:col-span-7 lg:col-start-3">
            {canExpandToc ? (
              <button
                type="button"
                aria-expanded={tocOpen}
                aria-label={
                  activeHeading
                    ? `${t.blog.tableOfContents}: ${activeHeading.text}`
                    : t.blog.tableOfContents
                }
                onClick={() => setTocOpen(open => !open)}
                className="-mx-2 flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-left transition-colors outline-offset-2 outline-ring hover:bg-accent/60 focus-visible:outline-2 md:pointer-events-none md:mx-0 md:cursor-default md:px-0 md:py-0 md:hover:bg-transparent"
              >
                <div className="min-w-0 flex-1">{barTitle}</div>
                <ChevronDownIcon
                  aria-hidden="true"
                  className={cn(
                    'size-4 shrink-0 text-muted-foreground transition-transform duration-200 md:hidden',
                    tocOpen && 'rotate-180 text-foreground',
                  )}
                />
              </button>
            ) : (
              <div className="min-w-0 flex-1">{barTitle}</div>
            )}
            {actions && <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">{actions}</div>}
          </div>
        </div>
      </div>
      {tocOpen && canExpandToc && (
        <div className="border-t border-border/70 bg-background/95 md:hidden">
          <nav
            aria-label={t.blog.tableOfContents}
            className="canvas max-h-[60dvh] overflow-y-auto py-3"
          >
            <HeadingList
              headings={headings}
              activeId={activeId}
              onSelect={selectedId => {
                setActiveId(selectedId)
                setTocOpen(false)
                window.requestAnimationFrame(() => {
                  document
                    .getElementById(selectedId)
                    ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
                })
              }}
            />
          </nav>
        </div>
      )}
    </div>
  )
}
