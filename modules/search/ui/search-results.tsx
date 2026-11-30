'use client'

import Link from 'next/link'
import { FileTextIcon, ImageIcon } from 'lucide-react'
import { AnimatedBackground } from '@/components/motion/animated-background'
import { formatDate, getMessages, type Locale } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'
import type { SearchHit, SearchResponse, SearchSnippetSegment } from '../model'

export function HighlightedText({ segments }: { segments: SearchSnippetSegment[] }) {
  return (
    <>
      {segments.map((segment, index) =>
        segment.matched ? (
          <mark
            key={index}
            className="rounded-xs bg-primary/15 px-0.5 font-medium text-foreground underline decoration-primary/40 underline-offset-2"
          >
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  )
}

function HitCard({
  hit,
  active,
  onHighlight,
  onNavigate,
  locale,
}: {
  hit: SearchHit
  active: boolean
  onHighlight?: () => void
  onNavigate?: () => void
  locale: Locale
}) {
  const t = getMessages(locale)

  if (hit.kind === 'gallery') {
    return (
      <Link
        href={hit.href}
        onMouseEnter={onHighlight}
        onFocus={onHighlight}
        onClick={onNavigate}
        data-active={active ? 'true' : undefined}
        className={cn(
          'flex items-start gap-3 rounded-xl p-3 transition-colors outline-offset-2 outline-ring focus-visible:outline-2',
        )}
      >
        <div className="aspect-[4/3] w-16 shrink-0 overflow-hidden rounded-md border bg-muted">
          { }
          <img
            src={routes.media(hit.mediaId)}
            alt={hit.title}
            width={hit.width}
            height={hit.height}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="truncate font-medium">
              <HighlightedText segments={hit.titleSegments} />
            </h3>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground sm:text-sm">
              <ImageIcon className="size-3.5" aria-hidden="true" />
              {t.searchPage.typeGallery}
            </span>
          </div>
          {hit.detailSegments.length > 0 && (
            <p className="line-clamp-2 text-sm text-muted-foreground">
              <HighlightedText segments={hit.detailSegments} />
            </p>
          )}
        </div>
      </Link>
    )
  }

  return (
    <Link
      href={hit.href}
      onMouseEnter={onHighlight}
      onFocus={onHighlight}
      onClick={onNavigate}
      data-active={active ? 'true' : undefined}
      className={cn(
        'block rounded-xl p-3 transition-colors outline-offset-2 outline-ring focus-visible:outline-2',
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="min-w-0 truncate font-medium">
          <HighlightedText segments={hit.titleSegments} />
        </h3>
        <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground sm:text-sm">
          <span className="inline-flex items-center gap-1">
            <FileTextIcon className="size-3.5" aria-hidden="true" />
            {t.searchPage.typePost}
          </span>
          <time dateTime={hit.publishedAt}>{formatDate(hit.publishedAt, locale)}</time>
        </div>
      </div>
      {hit.excerptSegments.length > 0 && (
        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
          <HighlightedText segments={hit.excerptSegments} />
        </p>
      )}
    </Link>
  )
}

type SearchResultsProps = {
  response: SearchResponse
  activeIndex?: number
  onHighlight?: (index: number) => void
  onNavigate?: () => void
  emptyIdleText?: string
  locale?: Locale
}

export function SearchResults({
  response,
  activeIndex = -1,
  onHighlight,
  onNavigate,
  emptyIdleText,
  locale = 'en',
}: SearchResultsProps) {
  const t = getMessages(locale)
  if (!response.query) {
    return <p className="text-sm text-muted-foreground">{emptyIdleText ?? t.searchPage.idleHint}</p>
  }

  if (response.hits.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {t.searchPage.noResults(response.query)}
      </p>
    )
  }

  const activeHit = activeIndex >= 0 ? response.hits[activeIndex] : undefined
  const activeKey = activeHit ? `${activeHit.kind}:${activeHit.id}` : undefined

  return (
    <ul aria-label="Search results" className="divide-y divide-border">
      <AnimatedBackground
        enableHover
        fullWidth
        value={activeKey}
        onValueChange={nextId => {
          if (!onHighlight || !nextId) return
          const matchedIndex = response.hits.findIndex(hit => `${hit.kind}:${hit.id}` === nextId)
          if (matchedIndex >= 0) onHighlight(matchedIndex)
        }}
        className="h-full w-full rounded-xl border border-border/60 bg-accent"
        transition={{
          type: 'spring',
          bounce: 0,
          duration: 0.2,
        }}
      >
        {response.hits.map((hit, index) => {
          const hitKey = `${hit.kind}:${hit.id}`
          return (
            <li key={hitKey} data-id={hitKey} className="rounded-xl py-1 first:pt-0 last:pb-0">
              <HitCard
                hit={hit}
                active={index === activeIndex}
                onHighlight={onHighlight ? () => onHighlight(index) : undefined}
                onNavigate={onNavigate}
                locale={locale}
              />
            </li>
          )
        })}
      </AnimatedBackground>
    </ul>
  )
}
