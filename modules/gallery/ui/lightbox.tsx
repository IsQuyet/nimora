'use client'

import { useCallback, useEffect, useRef } from 'react'
import Link from 'next/link'
import { ChevronLeftIcon, ChevronRightIcon, ExternalLinkIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import type { PublishedGalleryItem } from '../model'

type GalleryLightboxProps = {
  items: PublishedGalleryItem[]
  activeIndex: number | null
  onClose: () => void
  onSelectIndex: (index: number) => void
}

const SWIPE_THRESHOLD_PX = 48

/**
 * 基于官方 shadcn Dialog 的全屏沉浸暗室灯箱：
 * - 去掉厚重卡片外壳，让照片在全视口暗室中充分舒展；
 * - 舞台左右两侧提供垂直贯穿的宽大翻页热区，同时支持移动端左右滑动手势与桌面端键盘 `← / →`；
 * - 独立详情页入口收口在底栏右侧，点空白舞台背景或右上角关闭钮即可退出。
 */
export function GalleryLightbox({
  items,
  activeIndex,
  onClose,
  onSelectIndex,
}: GalleryLightboxProps) {
  const { t, formatDate } = useI18n()
  const active = activeIndex !== null ? items[activeIndex] ?? null : null
  const hasMultiple = items.length > 1
  const swipeStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(null)

  const goPrev = useCallback(() => {
    if (activeIndex === null || !hasMultiple) return
    onSelectIndex(activeIndex === 0 ? items.length - 1 : activeIndex - 1)
  }, [activeIndex, hasMultiple, items.length, onSelectIndex])

  const goNext = useCallback(() => {
    if (activeIndex === null || !hasMultiple) return
    onSelectIndex(activeIndex === items.length - 1 ? 0 : activeIndex + 1)
  }, [activeIndex, hasMultiple, items.length, onSelectIndex])

  useEffect(() => {
    if (activeIndex === null || !hasMultiple) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        goPrev()
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        goNext()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeIndex, goNext, goPrev, hasMultiple])

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!hasMultiple) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    swipeStartRef.current = {
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId,
    }
  }

  function handlePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const start = swipeStartRef.current
    swipeStartRef.current = null
    if (!start || start.pointerId !== event.pointerId || !hasMultiple) return

    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx > 0) goPrev()
      else goNext()
    }
  }

  function handlePointerCancel() {
    swipeStartRef.current = null
  }

  return (
    <Dialog open={active !== null} onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent
        showCloseButton={false}
        className="inset-0 top-0 left-0 flex h-dvh max-h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 bg-code/95 p-0 text-code-foreground shadow-none backdrop-blur-md sm:max-w-none"
      >
        {active && activeIndex !== null && (
          <>
            {/* 顶部极简浮层：左上计数，右上独立关闭钮（彻底远离翻页热区防误触） */}
            <div className="flex shrink-0 items-center justify-between gap-4 px-4 pt-4 pb-2 sm:px-6 sm:pt-5">
              {hasMultiple ? (
                <span className="inline-flex items-center rounded-full border border-code-foreground/15 bg-code-foreground/10 px-3 py-1 text-xs tabular-nums text-code-foreground/80">
                  {activeIndex + 1} / {items.length}
                </span>
              ) : (
                <span aria-hidden="true" />
              )}

              <DialogClose asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t.gallery.closeLightbox}
                  className="size-10 border border-code-foreground/15 bg-code-foreground/10 text-code-foreground hover:bg-code-foreground/20 hover:text-code-foreground dark:hover:bg-code-foreground/20"
                >
                  <XIcon />
                </Button>
              </DialogClose>
            </div>

            {/* 中央暗室舞台：支持点击空白遮罩关闭、左右大热区点击与移动端左右滑动切图 */}
            <div
              data-testid="gallery-lightbox-stage"
              onClick={event => {
                if (event.target === event.currentTarget) onClose()
              }}
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              className="relative flex min-h-0 flex-1 touch-pan-y items-center justify-center px-3 py-2 sm:px-24 sm:py-4"
            >
              {hasMultiple && (
                <button
                  type="button"
                  aria-label={t.gallery.previousPhoto}
                  onClick={goPrev}
                  className="group/nav absolute inset-y-0 left-0 z-10 flex w-1/5 min-w-16 max-w-36 cursor-pointer items-center justify-start px-3 outline-none sm:px-6"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-r from-code-foreground/12 to-transparent opacity-0 transition-opacity duration-200 group-hover/nav:opacity-100 group-focus-visible/nav:opacity-100"
                  />
                  <ChevronLeftIcon
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="relative size-7 rounded-md text-code-foreground/45 transition-[color,transform] duration-200 group-hover/nav:-translate-x-1 group-hover/nav:text-code-foreground group-focus-visible/nav:text-code-foreground group-focus-visible/nav:outline-2 group-focus-visible/nav:outline-offset-4 group-focus-visible/nav:outline-ring sm:size-8"
                  />
                </button>
              )}

              {/* 保持原图宽高比展示，不走默认图片代理以与私有/缓存策略一致。 */}
              { }
              <img
                src={routes.media(active.mediaId)}
                alt={active.title}
                width={active.media.width}
                height={active.media.height}
                draggable={false}
                className="max-h-[76dvh] w-auto max-w-full select-none rounded-lg object-contain shadow-2xl"
              />

              {hasMultiple && (
                <button
                  type="button"
                  aria-label={t.gallery.nextPhoto}
                  onClick={goNext}
                  className="group/nav absolute inset-y-0 right-0 z-10 flex w-1/5 min-w-16 max-w-36 cursor-pointer items-center justify-end px-3 outline-none sm:px-6"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-l from-code-foreground/12 to-transparent opacity-0 transition-opacity duration-200 group-hover/nav:opacity-100 group-focus-visible/nav:opacity-100"
                  />
                  <ChevronRightIcon
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="relative size-7 rounded-md text-code-foreground/45 transition-[color,transform] duration-200 group-hover/nav:translate-x-1 group-hover/nav:text-code-foreground group-focus-visible/nav:text-code-foreground group-focus-visible/nav:outline-2 group-focus-visible/nav:outline-offset-4 group-focus-visible/nav:outline-ring sm:size-8"
                  />
                </button>
              )}
            </div>

            {/* 底部极简信息与独立详情页入口 */}
            <div className="flex shrink-0 flex-wrap items-end justify-between gap-4 px-4 pt-2 pb-5 sm:px-6 sm:pb-6">
              <div className="min-w-0 flex-1 space-y-1">
                <DialogTitle className="truncate text-base font-medium text-code-foreground">
                  {active.title}
                </DialogTitle>
                {active.caption ? (
                  <DialogDescription className="max-w-2xl text-sm text-code-foreground/75">
                    {active.caption}
                  </DialogDescription>
                ) : (
                  <DialogDescription className="sr-only">
                    {active.title}
                  </DialogDescription>
                )}
                <p className="text-xs tabular-nums text-code-foreground/55">
                  {[
                    active.location || null,
                    active.takenAt ? formatDate(`${active.takenAt}T00:00:00Z`) : null,
                    `${active.media.width}×${active.media.height}`,
                  ].filter(Boolean).join(' · ')}
                </p>
              </div>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="border-code-foreground/20 bg-code-foreground/10 text-code-foreground hover:border-code-foreground/35 hover:bg-code-foreground/20 hover:text-code-foreground dark:border-code-foreground/20 dark:bg-code-foreground/10 dark:hover:bg-code-foreground/20"
              >
                <Link href={routes.galleryItem(active.id)} onClick={onClose}>
                  <span>{t.gallery.openDetailPage}</span>
                  <ExternalLinkIcon aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
