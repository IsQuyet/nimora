'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowUpRightIcon, Maximize2Icon } from 'lucide-react'
import { Spotlight } from '@/components/motion/spotlight'
import { Tilt } from '@/components/motion/tilt'
import { Card } from '@/components/ui/card'
import { formatYearMonth, useI18n, type Locale } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'
import type { PublishedGalleryItem } from '../model'
import { GalleryLightbox } from './lightbox'

type GalleryGridProps = {
  items: PublishedGalleryItem[]
  variant?: 'archive' | 'showcase'
}

function formatMeta(item: PublishedGalleryItem, locale: Locale) {
  const parts: string[] = []
  if (item.location) parts.push(item.location)
  parts.push(
    item.takenAt
      ? formatYearMonth(`${item.takenAt}T00:00:00Z`, locale)
      : formatYearMonth(item.publishedAt, locale),
  )
  return parts.join(' · ')
}

function GalleryPhotoCard({
  item,
  variant,
  locale,
  previewLabel,
  onPreview,
}: {
  item: PublishedGalleryItem
  variant: 'archive' | 'showcase'
  locale: Locale
  previewLabel: string
  onPreview: () => void
}) {
  const isShowcase = variant === 'showcase'

  return (
    <Tilt
      rotationFactor={5}
      isReverse
      className={cn(
        'group rounded-2xl transition-shadow duration-200 hover:shadow-lg',
        isShowcase && 'h-full',
      )}
    >
      {/* 外层 1px 边框微光壳：复用 Spotlight 仅照亮卡片边缘，呼应首页卡片材质 */}
      <div
        className={cn(
          'relative overflow-hidden rounded-2xl bg-border p-px',
          isShowcase && 'h-full',
        )}
      >
        <Spotlight
          size={180}
          className="from-foreground/60 via-foreground/30 to-transparent blur-xl"
        />

        {/* 单个官方 shadcn Card 承载完整通栏画册卡（照片零缩放，保留原片完整构图） */}
        <Card
          className={cn(
            'relative gap-0 overflow-hidden rounded-[15px] border-0 bg-card p-0',
            isShowcase && 'h-full',
          )}
        >
          <button
            type="button"
            onClick={onPreview}
            aria-label={previewLabel}
            className={cn(
              'group/photo relative block w-full cursor-zoom-in overflow-hidden bg-muted outline-offset-[-2px] outline-ring focus-visible:outline-2',
              isShowcase && 'aspect-[4/3]',
            )}
            style={
              isShowcase
                ? undefined
                : { aspectRatio: `${item.media.width} / ${item.media.height}` }
            }
          >
            { }
            <img
              src={routes.media(item.mediaId)}
              alt={item.title}
              width={item.media.width}
              height={item.media.height}
              loading="lazy"
              className="h-full w-full object-cover"
            />
            {/* 相纸表面极淡跟随柔光：轻模拟实体覆膜画册倾斜反光，保持克制不抢画面原色 */}
            <Spotlight
              size={260}
              className="from-background/28 via-background/10 to-transparent blur-2xl dark:from-foreground/14 dark:via-foreground/5 dark:to-transparent"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-2.5 right-2.5 inline-flex size-7 items-center justify-center rounded-full border border-background/20 bg-overlay text-background opacity-0 backdrop-blur-sm transition-[opacity,transform] duration-200 group-hover:opacity-100 group-hover/photo:scale-105 group-focus-within:opacity-100 dark:border-foreground/15 dark:text-foreground"
            >
              <Maximize2Icon className="size-3.5" />
            </span>
          </button>

          <Link
            href={routes.galleryItem(item.id)}
            className={cn(
              'group/caption block space-y-1 border-t border-border/60 px-3.5 py-3 transition-colors outline-offset-[-2px] outline-ring group-hover:bg-accent group-focus-within:bg-accent focus-visible:outline-2',
              isShowcase && 'flex-1',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1">
                <span className="truncate font-medium text-foreground">{item.title}</span>
                <ArrowUpRightIcon
                  className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-[opacity,color] duration-200 group-hover:opacity-100 group-hover/caption:text-foreground group-focus-within:opacity-100"
                  aria-hidden="true"
                />
              </span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {formatMeta(item, locale)}
              </span>
            </div>
            {!isShowcase && item.caption && (
              <p className="line-clamp-2 text-sm text-muted-foreground">{item.caption}</p>
            )}
          </Link>
        </Card>
      </div>
    </Tilt>
  )
}

/**
 * 画廊展示网格：`archive` 在 `/gallery` 按原始宽高比排布；`showcase` 在首页用 3 列 4:3 精选窗。
 */
export function GalleryGrid({ items, variant = 'archive' }: GalleryGridProps) {
  const { locale, t } = useI18n()
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  if (items.length === 0) {
    return <p className="text-muted-foreground">{t.gallery.noPublishedWorks}</p>
  }

  return (
    <>
      {variant === 'showcase' ? (
        <ul aria-label="Featured gallery" className="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3">
          {items.map((item, index) => (
            <li key={item.id} className="relative hover:z-10">
              <GalleryPhotoCard
                item={item}
                variant="showcase"
                locale={locale}
                previewLabel={t.gallery.previewItem(item.title)}
                onPreview={() => setActiveIndex(index)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <ul aria-label="Gallery photos" className="columns-1 gap-6 space-y-6 sm:columns-2 md:columns-3">
          {items.map((item, index) => (
            <li key={item.id} className="relative break-inside-avoid hover:z-10">
              <GalleryPhotoCard
                item={item}
                variant="archive"
                locale={locale}
                previewLabel={t.gallery.previewItem(item.title)}
                onPreview={() => setActiveIndex(index)}
              />
            </li>
          ))}
        </ul>
      )}

      <GalleryLightbox
        items={items}
        activeIndex={activeIndex}
        onClose={() => setActiveIndex(null)}
        onSelectIndex={setActiveIndex}
      />
    </>
  )
}
