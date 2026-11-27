'use client'

import { useMemo, useState } from 'react'
import { CheckIcon, ChevronDownIcon, Loader2Icon, RefreshCwIcon, SparklesIcon } from 'lucide-react'
import {
  ModelSelector,
  ModelSelectorContent,
  ModelSelectorEmpty,
  ModelSelectorGroup,
  ModelSelectorInput,
  ModelSelectorItem,
  ModelSelectorList,
  ModelSelectorName,
  ModelSelectorSeparator,
  ModelSelectorTrigger,
} from '@/components/ai-elements/model-selector'
import { PromptInputButton } from '@/components/ai-elements/prompt-input'
import { Button } from '@/components/ui/button'
import { routes } from '@/lib/routes'

type ModelsDiscoveryResponse = {
  defaultModel: string
  models: string[]
  fetched: boolean
  error?: string
}

/**
 * 基于官方 `@ai-elements/model-selector` 的可搜索模型切换器，挂载在输入栏底部工具区。
 * 仅在管理员打开面板时按需拉取上游 `/models`，失败或未实现时静默降级并允许手工输入模型名。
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
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [discoveryError, setDiscoveryError] = useState<string | null>(null)
  const [discoveredModels, setDiscoveredModels] = useState<string[]>(() => [defaultModel])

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

  const allOptions = useMemo(
    () => Array.from(new Set([defaultModel, selectedModel, ...discoveredModels].filter(Boolean))),
    [defaultModel, selectedModel, discoveredModels],
  )

  const customCandidate = query.trim()
  const showCustomCandidate = Boolean(
    customCandidate && !allOptions.some(item => item.toLowerCase() === customCandidate.toLowerCase()),
  )

  function handleChoose(nextModel: string) {
    onSelectModel(nextModel)
    setOpen(false)
    setQuery('')
  }

  if (!configured) {
    return (
      <span className="inline-flex items-center gap-1 px-2 text-xs text-muted-foreground">
        <SparklesIcon className="size-3.5" />
        <code className="text-foreground">{selectedModel}</code>
      </span>
    )
  }

  return (
    <ModelSelector
      open={open}
      onOpenChange={next => {
        setOpen(next)
        if (next && configured && !hasLoaded && !loading) {
          void loadModels()
        }
        if (!next) setQuery('')
      }}
    >
      <ModelSelectorTrigger asChild>
        <PromptInputButton
          aria-label="Select model"
          disabled={disabled}
          size="sm"
          tooltip="Switch model"
          className="max-w-44 gap-1 text-xs"
        >
          <SparklesIcon className="size-3.5 shrink-0" />
          <span className="truncate font-mono">{selectedModel}</span>
          <ChevronDownIcon className="size-3 shrink-0 opacity-70" />
        </PromptInputButton>
      </ModelSelectorTrigger>
      <ModelSelectorContent title="Select model">
        <div className="pr-10">
          <ModelSelectorInput
            aria-label="Search models"
            placeholder="Search or enter model…"
            value={query}
            onValueChange={setQuery}
          />
        </div>
        <ModelSelectorList>
          <ModelSelectorEmpty>
            {showCustomCandidate ? 'Press below to use custom model.' : 'No matching models.'}
          </ModelSelectorEmpty>
          <ModelSelectorGroup heading="Available models">
            {allOptions.map(option => {
              const active = option === selectedModel
              return (
                <ModelSelectorItem
                  key={option}
                  value={option}
                  onSelect={() => handleChoose(option)}
                >
                  <ModelSelectorName className="font-mono text-xs">{option}</ModelSelectorName>
                  {option === defaultModel && (
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      default
                    </span>
                  )}
                  {active && <CheckIcon className="size-3.5 shrink-0" />}
                </ModelSelectorItem>
              )
            })}
          </ModelSelectorGroup>
          {showCustomCandidate && (
            <>
              <ModelSelectorSeparator />
              <ModelSelectorGroup heading="Custom">
                <ModelSelectorItem value={customCandidate} onSelect={() => handleChoose(customCandidate)}>
                  <ModelSelectorName className="font-mono text-xs">
                    Use &ldquo;{customCandidate}&rdquo;
                  </ModelSelectorName>
                </ModelSelectorItem>
              </ModelSelectorGroup>
            </>
          )}
        </ModelSelectorList>
        <div className="flex items-center justify-between gap-2 border-t px-3 py-1.5 text-[11px] text-muted-foreground">
          <span className="min-w-0 truncate">
            {discoveryError ? discoveryError : `${allOptions.length} models`}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Refresh models"
            disabled={loading}
            onClick={() => void loadModels()}
            className="h-6 px-2 text-[11px]"
          >
            {loading ? <Loader2Icon className="size-3 animate-spin" /> : <RefreshCwIcon className="size-3" />}
            Refresh
          </Button>
        </div>
      </ModelSelectorContent>
    </ModelSelector>
  )
}
