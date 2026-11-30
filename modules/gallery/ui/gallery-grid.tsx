'use client'

import { useState } from 'react'
import Link from 'next/link'
import { formatYearMonth, useI18n, type Locale } from '@/lib/i18n'
import { routes } from '@/lib/routes'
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
            <li key={item.id} className="space-y-1.5">
              <button
                type="button"
                onClick={() => setActiveIndex(index)}
                aria-label={t.gallery.previewItem(item.title)}
                className="group block w-full cursor-zoom-in overflow-hidden rounded-xl border border-border/60 bg-muted outline-offset-2 outline-ring focus-visible:outline-2"
              >
                <div className="aspect-[4/3] w-full overflow-hidden">
                  { }
                  <img
                    src={routes.media(item.mediaId)}
                    alt={item.title}
                    width={item.media.width}
                    height={item.media.height}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </div>
              </button>
              <Link
                href={routes.galleryItem(item.id)}
                className="-mx-2 flex items-baseline justify-between gap-2 rounded-xl px-2 py-1.5 transition-colors outline-offset-2 outline-ring hover:bg-accent/60 focus-visible:outline-2"
              >
                <span className="truncate font-medium text-foreground">{item.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground sm:text-sm">{formatMeta(item, locale)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <ul aria-label="Gallery photos" className="columns-1 gap-6 space-y-6 sm:columns-2 md:columns-3">
          {items.map((item, index) => (
            <li key={item.id} className="break-inside-avoid space-y-1.5">
              <button
                type="button"
                onClick={() => setActiveIndex(index)}
                aria-label={t.gallery.previewItem(item.title)}
                className="group block w-full cursor-zoom-in overflow-hidden rounded-xl border border-border/60 bg-muted outline-offset-2 outline-ring focus-visible:outline-2"
                style={{ aspectRatio: `${item.media.width} / ${item.media.height}` }}
              >
                { }
                <img
                  src={routes.media(item.mediaId)}
                  alt={item.title}
                  width={item.media.width}
                  height={item.media.height}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.015]"
                />
              </button>
              <Link
                href={routes.galleryItem(item.id)}
                className="-mx-2 block space-y-0.5 rounded-xl px-2 py-1.5 transition-colors outline-offset-2 outline-ring hover:bg-accent/60 focus-visible:outline-2"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-medium text-foreground">{item.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground sm:text-sm">{formatMeta(item, locale)}</span>
                </div>
                {item.caption && (
                  <p className="line-clamp-2 text-sm text-muted-foreground">{item.caption}</p>
                )}
              </Link>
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
