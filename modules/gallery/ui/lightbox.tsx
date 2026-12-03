'use client'

import { useCallback, useEffect, useRef } from 'react'
import Link from 'next/link'
import { ChevronLeftIcon, ChevronRightIcon, ExternalLinkIcon, XIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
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
 * 基于官方 shadcn Dialog 的全屏沉浸灯箱：
 * - 完整遵循全站明暗主题、强调色语义变量与标准 Button / Badge 控件；
 * - 舞台左右两侧提供宽大可点热区（克制背景与箭头提亮，无多余位移），同时支持移动端滑动与桌面端键盘翻页；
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
        className="inset-0 top-0 left-0 flex h-dvh max-h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 bg-background/95 p-0 text-foreground shadow-none backdrop-blur-md sm:max-w-none"
      >
        {active && activeIndex !== null && (
          <>
            {/* 顶部极简浮层：左上标准 Badge 计数，右上标准 Button 关闭钮 */}
            <div className="flex shrink-0 items-center justify-between gap-4 px-4 pt-4 pb-2 sm:px-6 sm:pt-5">
              {hasMultiple ? (
                <Badge variant="secondary" className="px-3 py-1 tabular-nums">
                  {activeIndex + 1} / {items.length}
                </Badge>
              ) : (
                <span aria-hidden="true" />
              )}

              <DialogClose asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t.gallery.closeLightbox}
                  className="size-11 [&_svg:not([class*='size-'])]:size-5"
                >
                  <XIcon />
                </Button>
              </DialogClose>
            </div>

            {/* 中央舞台：支持点击空白关闭、左右宽大热区克制高亮与移动端左右滑动切图 */}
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
                  className="group/nav absolute inset-y-3 left-2 z-10 flex w-1/5 min-w-14 max-w-32 cursor-pointer items-center justify-center rounded-2xl text-muted-foreground transition-colors outline-offset-2 outline-ring hover:bg-accent/60 hover:text-foreground focus-visible:outline-2 sm:left-4"
                >
                  <ChevronLeftIcon
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="size-7 sm:size-8"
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
                className="max-h-[76dvh] w-auto max-w-full select-none rounded-lg border border-border/60 object-contain shadow-xl"
              />

              {hasMultiple && (
                <button
                  type="button"
                  aria-label={t.gallery.nextPhoto}
                  onClick={goNext}
                  className="group/nav absolute inset-y-3 right-2 z-10 flex w-1/5 min-w-14 max-w-32 cursor-pointer items-center justify-center rounded-2xl text-muted-foreground transition-colors outline-offset-2 outline-ring hover:bg-accent/60 hover:text-foreground focus-visible:outline-2 sm:right-4"
                >
                  <ChevronRightIcon
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="size-7 sm:size-8"
                  />
                </button>
              )}
            </div>

            {/* 底部极简信息与标准 Button 详情页入口 */}
            <div className="flex shrink-0 flex-wrap items-end justify-between gap-4 border-t border-border/60 px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="min-w-0 flex-1 space-y-1">
                <DialogTitle className="truncate text-base font-medium text-foreground">
                  {active.title}
                </DialogTitle>
                {active.caption ? (
                  <DialogDescription className="max-w-2xl text-sm text-muted-foreground">
                    {active.caption}
                  </DialogDescription>
                ) : (
                  <DialogDescription className="sr-only">
                    {active.title}
                  </DialogDescription>
                )}
                <p className="text-xs tabular-nums text-muted-foreground">
                  {[
                    active.location || null,
                    active.takenAt ? formatDate(`${active.takenAt}T00:00:00Z`) : null,
                    `${active.media.width}×${active.media.height}`,
                  ].filter(Boolean).join(' · ')}
                </p>
              </div>
              <Button asChild variant="outline" size="sm">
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
