'use client'

import { useEffect, useRef, useState } from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRightIcon, FileTextIcon, ImageIcon, LayoutGridIcon, SearchIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import {
  DEFAULT_PALETTE_LIMIT,
  SEARCH_SCOPES,
  type SearchResponse,
  type SearchScope,
} from '../model'
import { SearchResults } from './search-results'

function emptyResponse(query: string, scope: SearchScope): SearchResponse {
  return {
    query,
    scope,
    terms: [],
    total: 0,
    counts: { all: 0, posts: 0, gallery: 0 },
    hits: [],
  }
}

/** 页头搜索触发器与 Ctrl/Cmd+K 快捷搜索弹窗。 */
export function SearchTrigger() {
  const router = useRouter()
  const { locale, t } = useI18n()
  const [open, setOpen] = useState(false)
  const scopeLabels: Record<SearchScope, string> = {
    all: t.searchPage.scopeAll,
    posts: t.searchPage.scopePosts,
    gallery: t.searchPage.scopeGallery,
  }
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<SearchScope>('all')
  const [response, setResponse] = useState<SearchResponse>(() => emptyResponse('', 'all'))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen(previous => !previous)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const trimmedQuery = query.trim()
  const activeResponse = trimmedQuery ? response : emptyResponse('', scope)
  const isLoading = Boolean(trimmedQuery) && loading
  const activeError = trimmedQuery ? error : null

  useEffect(() => {
    if (!open || !trimmedQuery) return

    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError(null)
      try {
        const params = new URLSearchParams({
          q: trimmedQuery,
          scope,
          limit: String(DEFAULT_PALETTE_LIMIT),
        })
        const res = await fetch(`${routes.searchApi}?${params.toString()}`, {
          signal: controller.signal,
        })
        if (!res.ok) throw new Error('Search request failed.')
        const data = (await res.json()) as SearchResponse
        if (controller.signal.aborted) return
        setResponse(data)
        setActiveIndex(0)
      } catch {
        if (!controller.signal.aborted) {
          setError('Could not load search results. Please try again.')
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }, 150)

    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [open, trimmedQuery, scope])

  function closeDialog() {
    setOpen(false)
  }

  function handleInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && activeResponse.hits.length > 0) {
      event.preventDefault()
      setActiveIndex(previous => (previous + 1) % activeResponse.hits.length)
    } else if (event.key === 'ArrowUp' && activeResponse.hits.length > 0) {
      event.preventDefault()
      setActiveIndex(previous => (previous <= 0 ? activeResponse.hits.length - 1 : previous - 1))
    } else if (event.key === 'Enter') {
      const selected = activeResponse.hits[activeIndex]
      if (selected && !event.shiftKey) {
        event.preventDefault()
        closeDialog()
        router.push(selected.href)
      } else if (trimmedQuery) {
        event.preventDefault()
        closeDialog()
        router.push(routes.searchWith(query, scope))
      }
    }
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={t.searchPage.title} title={`${t.searchPage.title} (Ctrl+K)`}>
          <SearchIcon />
        </Button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-xs" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={event => {
            event.preventDefault()
            inputRef.current?.focus()
          }}
          className="fixed inset-x-3 top-14 z-50 mx-auto flex max-h-[calc(100dvh-5rem)] max-w-2xl flex-col overflow-hidden rounded-2xl border bg-popover text-popover-foreground shadow-xl sm:inset-x-6 sm:top-20"
        >
          <DialogPrimitive.Title className="sr-only">{t.searchPage.dialogTitle}</DialogPrimitive.Title>

          <div className="flex items-center gap-2 border-b px-4 py-3">
            <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
            <input
              ref={inputRef}
              aria-label={t.searchPage.dialogInputLabel}
              placeholder={t.searchPage.dialogPlaceholder}
              value={query}
              onChange={event => setQuery(event.target.value)}
              onKeyDown={handleInputKeyDown}
              className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
            />
            {query && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t.searchPage.clearSearch}
                onClick={() => {
                  setQuery('')
                  inputRef.current?.focus()
                }}
              >
                <XIcon />
              </Button>
            )}
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="ghost" size="sm" aria-label={t.common.close ?? 'Close'}>
                <XIcon />
                <span>Esc</span>
              </Button>
            </DialogPrimitive.Close>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 text-sm">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Search scope">
              {SEARCH_SCOPES.map(candidate => {
                const ScopeIcon =
                  candidate === 'posts'
                    ? FileTextIcon
                    : candidate === 'gallery'
                      ? ImageIcon
                      : LayoutGridIcon
                const active = scope === candidate
                return (
                  <Button
                    key={candidate}
                    type="button"
                    size="sm"
                    variant={active ? 'default' : 'outline'}
                    aria-pressed={active}
                    onClick={() => {
                      setScope(candidate)
                      setActiveIndex(0)
                    }}
                  >
                    <ScopeIcon aria-hidden="true" />
                    <span>
                      {scopeLabels[candidate]}
                      {trimmedQuery ? ` (${activeResponse.counts[candidate]})` : ''}
                    </span>
                  </Button>
                )
              })}
            </div>
            {isLoading && <span className="text-sm text-muted-foreground">{t.common.loading}</span>}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
            {activeError ? (
              <p role="alert" className="text-sm text-destructive">{activeError}</p>
            ) : isLoading && trimmedQuery && activeResponse.hits.length === 0 ? (
              <div aria-busy="true" className="space-y-3 py-1">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="space-y-2 rounded-xl p-3">
                    <div className="flex items-center justify-between gap-4">
                      <Skeleton className="h-4 w-1/2 rounded-md" />
                      <Skeleton className="h-3.5 w-20 rounded-md" />
                    </div>
                    <Skeleton className="h-3.5 w-5/6 rounded-md" />
                  </div>
                ))}
              </div>
            ) : (
              <SearchResults
                response={activeResponse}
                activeIndex={activeIndex}
                onHighlight={setActiveIndex}
                onNavigate={closeDialog}
                locale={locale}
              />
            )}
          </div>

          {trimmedQuery && (
            <div className="flex items-center justify-between gap-3 border-t px-4 py-2.5 text-xs text-muted-foreground sm:text-sm">
              <span>{t.searchPage.keyboardHint}</span>
              <Link
                href={routes.searchWith(query, scope)}
                onClick={closeDialog}
                className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
              >
                <span>{t.searchPage.openSearchPage(activeResponse.total)}</span>
                <ArrowRightIcon className="size-4" aria-hidden="true" />
              </Link>
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
