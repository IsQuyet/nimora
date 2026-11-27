'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckIcon, ChevronDownIcon, Loader2Icon, RefreshCwIcon, SearchIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/primitives/field'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'

type ModelsDiscoveryResponse = {
  defaultModel: string
  models: string[]
  fetched: boolean
  error?: string
}

/**
 * 顶部状态栏可搜索模型切换器。
 * 仅在管理员点击打开时懒加载上游 `/models`，失败或未实现时静默降级并允许手工输入模型名。
 */
export function AgentModelPicker({
  defaultModel,
  selectedModel,
  configured,
  disabled = false,
  onSelectModel,
}: {
  defaultModel: string
  selectedModel: string
  configured: boolean
  disabled?: boolean
  onSelectModel: (model: string) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [discoveryError, setDiscoveryError] = useState<string | null>(null)
  const [discoveredModels, setDiscoveredModels] = useState<string[]>(() => [defaultModel])

  useEffect(() => {
    if (!open) return
    function handlePointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  async function loadModels() {
    if (!configured || loading) return
    setLoading(true)
    setDiscoveryError(null)
    try {
      const response = await fetch(routes.admin.agentModelsApi, { cache: 'no-store' })
      if (!response.ok) {
        setDiscoveryError(`HTTP ${response.status}`)
        return
      }
      const payload = (await response.json()) as ModelsDiscoveryResponse
      const list = Array.isArray(payload.models) && payload.models.length > 0 ? payload.models : [defaultModel]
      setDiscoveredModels(Array.from(new Set([defaultModel, ...list])))
      setDiscoveryError(payload.fetched ? null : (payload.error ?? null))
      setHasLoaded(true)
    } catch {
      setDiscoveryError('Failed to fetch /models')
    } finally {
      setLoading(false)
    }
  }

  function toggleOpen() {
    if (!configured || disabled) return
    const nextOpen = !open
    setOpen(nextOpen)
    if (nextOpen) {
      setQuery('')
      if (!hasLoaded) void loadModels()
      window.setTimeout(() => searchInputRef.current?.focus(), 0)
    }
  }

  const normalizedQuery = query.trim().toLowerCase()
  const allOptions = useMemo(
    () => Array.from(new Set([defaultModel, selectedModel, ...discoveredModels].filter(Boolean))),
    [defaultModel, selectedModel, discoveredModels],
  )
  const filteredOptions = useMemo(() => {
    if (!normalizedQuery) return allOptions
    return allOptions.filter(item => item.toLowerCase().includes(normalizedQuery))
  }, [allOptions, normalizedQuery])

  const customCandidate = query.trim()
  const showCustomCandidate = Boolean(
    customCandidate && !allOptions.some(item => item.toLowerCase() === customCandidate.toLowerCase()),
  )

  function chooseModel(nextModel: string) {
    onSelectModel(nextModel)
    setOpen(false)
    setQuery('')
  }

  if (!configured) {
    return (
      <span>
        Model: <code className="text-foreground">{selectedModel}</code>
      </span>
    )
  }

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        aria-label="Select model"
        aria-expanded={open}
        disabled={disabled}
        onClick={toggleOpen}
        className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-background/80 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span>Model:</span>
        <code className="text-foreground">{selectedModel}</code>
        <ChevronDownIcon className="size-3.5 shrink-0" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Available models"
          className="absolute top-full left-0 z-40 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-xl border bg-popover p-2 text-popover-foreground shadow-lg"
        >
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchInputRef}
                value={query}
                onChange={event => setQuery(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter' && customCandidate) {
                    event.preventDefault()
                    chooseModel(filteredOptions[0] ?? customCandidate)
                  }
                }}
                placeholder="Search or enter model…"
                aria-label="Search models"
                className="h-8 py-1 pl-8 pr-2 text-xs"
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Refresh models"
              disabled={loading}
              onClick={() => void loadModels()}
            >
              {loading ? <Loader2Icon className="size-3.5 animate-spin" /> : <RefreshCwIcon className="size-3.5" />}
            </Button>
          </div>

          <div className="mt-2 max-h-56 space-y-0.5 overflow-y-auto" role="listbox" aria-label="Models">
            {filteredOptions.map(option => {
              const active = option === selectedModel
              return (
                <button
                  key={option}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => chooseModel(option)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent hover:text-accent-foreground',
                    active && 'bg-accent font-medium text-accent-foreground',
                  )}
                >
                  <span className="min-w-0 truncate font-mono">{option}</span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {option === defaultModel && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        default
                      </span>
                    )}
                    {active && <CheckIcon className="size-3.5 text-foreground" />}
                  </span>
                </button>
              )
            })}

            {filteredOptions.length === 0 && !showCustomCandidate && (
              <p className="px-2 py-2 text-xs text-muted-foreground">No matching models.</p>
            )}

            {showCustomCandidate && (
              <button
                type="button"
                onClick={() => chooseModel(customCandidate)}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-dashed px-2 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent"
              >
                <span className="truncate">
                  Use <code className="font-mono">{customCandidate}</code>
                </span>
              </button>
            )}
          </div>

          {discoveryError && (
            <p className="mt-1.5 border-t pt-1.5 text-[11px] text-muted-foreground">
              {discoveryError}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
