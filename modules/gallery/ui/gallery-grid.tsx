'use client'

import { useState } from 'react'
import { Spotlight } from '@/components/motion/spotlight'
import { Tilt } from '@/components/motion/tilt'
import { Card } from '@/components/ui/card'
import { Carousel, CarouselContent, CarouselItem } from '@/components/ui/carousel'
import {
  MD_COL_SPAN_CLASS,
  SM_COL_SPAN_CLASS,
  computeBalancedRowSpans,
  type BalancedGridMaxCols,
  type GridColSpan12,
} from '@/lib/balanced-grid'
import { formatYearMonth, useI18n, type Locale } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'
import type { PublishedGalleryItem } from '../model'
import { GalleryLightbox } from './lightbox'

type GalleryGridProps = {
  items: PublishedGalleryItem[]
  variant?: 'archive' | 'showcase'
  /** 首页精选桌面端单行最大列数（默认为 3，遵循 12 列均衡分行）。 */
  maxColumns?: BalancedGridMaxCols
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
  desktopColSpan,
}: {
  item: PublishedGalleryItem
  variant: 'archive' | 'showcase'
  locale: Locale
  previewLabel: string
  onPreview: () => void
  desktopColSpan?: GridColSpan12
}) {
  const isShowcase = variant === 'showcase'
  const showcaseAspectClass =
    desktopColSpan === 12
      ? 'aspect-[4/3] md:aspect-[16/9] md:max-h-[460px]'
      : desktopColSpan === 6
        ? 'aspect-[4/3] md:aspect-[16/10]'
        : 'aspect-[4/3]'

  return (
    <button
      type="button"
      onClick={onPreview}
      aria-label={previewLabel}
      className={cn(
        'group block w-full cursor-pointer rounded-2xl text-left outline-offset-4 outline-ring focus-visible:outline-2',
        isShowcase && 'h-full',
      )}
    >
      <Tilt
        rotationFactor={5}
        isReverse
        className={cn(
          'rounded-2xl transition-shadow duration-200 group-hover:shadow-lg',
          isShowcase && 'h-full',
        )}
      >
        {/* 外层 1px 边框微光壳：复用 Spotlight 照亮卡片边缘，与首页卡片材质呼应 */}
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

          {/* 单个官方 shadcn Card 承载完整通栏画册卡（整卡统一点击进灯箱，照片零缩放） */}
          <Card
            className={cn(
              'relative gap-0 overflow-hidden rounded-[15px] border-0 bg-card p-0',
              isShowcase && 'h-full',
            )}
          >
            <div
              className={cn(
                'relative w-full shrink-0 overflow-hidden bg-muted',
                isShowcase && showcaseAspectClass,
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
                className="absolute inset-0 h-full w-full object-cover"
              />
              {/* 相纸表面极淡跟随柔光：轻模拟实体覆膜画册倾斜反光 */}
              <Spotlight
                size={260}
                className="from-background/28 via-background/10 to-transparent blur-2xl dark:from-foreground/14 dark:via-foreground/5 dark:to-transparent"
              />
            </div>

            <div
              className={cn(
                'space-y-1 border-t border-border/60 px-3.5 py-3 transition-colors group-hover:bg-accent group-focus-visible:bg-accent',
                isShowcase && 'flex-1',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium text-foreground">{item.title}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {formatMeta(item, locale)}
                </span>
              </div>
              {!isShowcase && item.caption && (
                <p className="line-clamp-2 text-sm text-muted-foreground">{item.caption}</p>
              )}
            </div>
          </Card>
        </div>
      </Tilt>
    </button>
  )
}

/**
 * 画廊展示网格：`archive` 在 `/gallery` 按原始宽高比排布；`showcase` 在首页用 3 列 4:3 精选窗。
 */
export function GalleryGrid({
  items,
  variant = 'archive',
  maxColumns = 3,
}: GalleryGridProps) {
  const { locale, t } = useI18n()
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  if (items.length === 0) {
    return <p className="text-muted-foreground">{t.gallery.noPublishedWorks}</p>
  }

  const smSpans = computeBalancedRowSpans(
    items.length,
    Math.min(maxColumns, 2) as BalancedGridMaxCols,
  )
  const mdSpans = computeBalancedRowSpans(items.length, maxColumns)

  return (
    <>
      {variant === 'showcase' ? (
        <>
          {/* 手机端（< sm）：居中起始 + 左右无限循环轻滑轨（零特殊逻辑，不引发整页横向滚动） */}
          <Carousel
            opts={{ align: 'center', loop: true }}
            aria-label="Featured gallery"
            className="-mx-(--canvas-margin) sm:hidden"
          >
            <CarouselContent className="-ml-3 py-1">
              {items.map((item, index) => (
                <CarouselItem key={item.id} className="basis-[82%] pl-3">
                  <GalleryPhotoCard
                    item={item}
                    variant="showcase"
                    locale={locale}
                    previewLabel={t.gallery.previewItem(item.title)}
                    onPreview={() => setActiveIndex(index)}
                  />
                </CarouselItem>
              ))}
            </CarouselContent>
          </Carousel>

          {/* 平板与桌面端（sm+）：12 列均衡分行画册网格（消除右侧空洞与末行孤卡） */}
          <ul aria-label="Featured gallery" className="hidden grid-cols-12 gap-6 sm:grid">
            {items.map((item, index) => {
              const smSpan = smSpans[index] ?? 6
              const mdSpan = mdSpans[index] ?? 4
              return (
                <li
                  key={item.id}
                  className={cn(
                    'relative col-span-12 hover:z-10',
                    SM_COL_SPAN_CLASS[smSpan],
                    MD_COL_SPAN_CLASS[mdSpan],
                  )}
                >
                  <GalleryPhotoCard
                    item={item}
                    variant="showcase"
                    locale={locale}
                    desktopColSpan={mdSpan}
                    previewLabel={t.gallery.previewItem(item.title)}
                    onPreview={() => setActiveIndex(index)}
                  />
                </li>
              )
            })}
          </ul>
        </>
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
