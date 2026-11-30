'use client'

import { useEffect, useState, type ReactNode, type RefObject } from 'react'
import { useI18n } from '@/lib/i18n'
import type { MarkdownHeading } from '@/modules/markdown/headings'
import { useActiveHeadingId } from '@/modules/markdown/ui/toc'

type StickyPostHeaderProps = {
  title: string
  headings: MarkdownHeading[]
  sentinelRef: RefObject<HTMLElement | null>
  actions?: ReactNode
  /** 移动端点击当前章节名时打开右侧目录抽屉。 */
  onChapterClick?: () => void
}

/**
 * 仿照 VS Code Sticky Scroll 的单行吸顶上下文栏：
 * - 当原文章标题仍在视口内时完全隐藏，零额外垂直占用；
 * - 向下滚动越过标题区后，在全站顶栏正下方固定展示单行「文章标题 / 当前章节」与高频操作，不推挤正文排版。
 */
export function StickyPostHeader({
  title,
  headings,
  sentinelRef,
  actions,
  onChapterClick,
}: StickyPostHeaderProps) {
  const { t } = useI18n()
  const [visible, setVisible] = useState(false)
  const [activeId] = useActiveHeadingId(headings, { fallbackToFirst: false })

  useEffect(() => {
    const target = sentinelRef.current
    if (!target || typeof IntersectionObserver === 'undefined') return

    const observer = new IntersectionObserver(
      entries => {
        const entry = entries[0]
        if (!entry) return
        // 当头部容器底部滚到站点固定顶栏（约 56px）上方之外时显示单行吸顶上下文条
        setVisible(!entry.isIntersecting && entry.boundingClientRect.bottom < 80)
      },
      { rootMargin: '-56px 0px 0px 0px', threshold: 0 },
    )

    observer.observe(target)
    return () => observer.disconnect()
  }, [sentinelRef])

  if (!visible) return null

  const activeHeading = activeId ? headings.find(item => item.id === activeId) : null

  return (
    <div
      role="region"
      aria-label={title || t.posts.untitled}
      className="fixed inset-x-0 top-(--header-height) z-30 border-b border-border/80 bg-background/92 backdrop-blur-md"
    >
      <div className="canvas py-1.5">
        <div className="canvas-grid">
          <div className="col-span-full flex min-h-8 items-center justify-between gap-2 sm:gap-3 md:col-span-8 lg:col-span-7 lg:col-start-3">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">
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
                  {onChapterClick ? (
                    <button
                      type="button"
                      onClick={onChapterClick}
                      aria-label={`${t.blog.openTocDrawer}: ${activeHeading.text}`}
                      className="min-w-0 flex-1 cursor-pointer truncate text-left text-muted-foreground transition-colors hover:text-foreground md:pointer-events-none md:cursor-default"
                    >
                      {activeHeading.text}
                    </button>
                  ) : (
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">
                      {activeHeading.text}
                    </span>
                  )}
                </>
              )}
            </div>
            {actions && <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">{actions}</div>}
          </div>
        </div>
      </div>
    </div>
  )
}
