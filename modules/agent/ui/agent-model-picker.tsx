'use client'

import { useMemo, useState } from 'react'
import { CheckIcon, ChevronDownIcon, SparklesIcon } from 'lucide-react'
import {
  ModelSelector,
  ModelSelectorContent,
  ModelSelectorEmpty,
  ModelSelectorGroup,
  ModelSelectorInput,
  ModelSelectorItem,
  ModelSelectorList,
  ModelSelectorName,
  ModelSelectorTrigger,
} from '@/components/ai-elements/model-selector'
import { PromptInputButton } from '@/components/ai-elements/prompt-input'
import type { AgentModelOption } from '../model'

/**
 * 基于 `@ai-elements/model-selector` 的纯模型切换器。
 * 仅从当前已授权清单中切换模型，模型配置与发现由管理员后台统一管理。
 */
export function AgentModelPicker({
  defaultModel,
  selectedModel,
  models = [],
  configured,
  disabled = false,
  onSelectModel,
}: {
  defaultModel: string
  selectedModel: string
  models?: AgentModelOption[]
  configured: boolean
  disabled?: boolean
  onSelectModel: (model: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const options = useMemo<AgentModelOption[]>(() => {
    if (models.length > 0) return models
    if (!defaultModel && !selectedModel) return []
    const fallbackId = selectedModel || defaultModel
    return [
      {
        id: fallbackId,
        providerId: 'default',
        providerName: 'Configured',
        protocol: 'openai-responses',
        modelId: fallbackId,
        label: fallbackId,
        isReasoning: false,
        isDefault: true,
      },
    ]
  }, [models, defaultModel, selectedModel])

  function handleChoose(nextModel: string) {
    onSelectModel(nextModel)
    setOpen(false)
    setQuery('')
  }

  if (!configured) {
    return (
      <span className="inline-flex items-center gap-1 px-2 text-xs text-muted-foreground">
        <SparklesIcon className="size-3.5" />
        <span>Unconfigured</span>
      </span>
    )
  }

  const activeLabel =
    options.find(item => item.modelId === selectedModel || item.id === selectedModel)?.label ||
    selectedModel ||
    defaultModel

  return (
    <ModelSelector
      open={open}
      onOpenChange={next => {
        setOpen(next)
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
          <span className="truncate font-mono">{activeLabel}</span>
          <ChevronDownIcon className="size-3 shrink-0 opacity-70" />
        </PromptInputButton>
      </ModelSelectorTrigger>
      <ModelSelectorContent title="Select model">
        <div className="pr-10">
          <ModelSelectorInput
            aria-label="Search models"
            placeholder="Filter enabled models…"
            value={query}
            onValueChange={setQuery}
          />
        </div>
        <ModelSelectorList>
          <ModelSelectorEmpty>No enabled models found.</ModelSelectorEmpty>
          <ModelSelectorGroup heading="Enabled models">
            {options.map(option => {
              const active = option.modelId === selectedModel || option.id === selectedModel
              return (
                <ModelSelectorItem
                  key={option.id}
                  value={`${option.label} ${option.modelId} ${option.providerName}`}
                  onSelect={() => handleChoose(option.id)}
                >
                  <div className="min-w-0 flex-1">
                    <ModelSelectorName className="truncate font-mono text-xs">
                      {option.label}
                    </ModelSelectorName>
                    <p className="truncate text-[10px] text-muted-foreground">
                      {option.providerName}
                      {option.isReasoning ? ' · reasoning' : ''}
                    </p>
                  </div>
                  {(option.isDefault || option.modelId === defaultModel) && (
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      default
                    </span>
                  )}
                  {active && <CheckIcon className="size-3.5 shrink-0" />}
                </ModelSelectorItem>
              )
            })}
          </ModelSelectorGroup>
        </ModelSelectorList>
      </ModelSelectorContent>
    </ModelSelector>
  )
}
