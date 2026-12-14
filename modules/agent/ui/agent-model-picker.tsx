'use client'

import { useMemo, useState } from 'react'
import { CheckIcon, ChevronDownIcon, SparklesIcon } from 'lucide-react'
import { AiModelBrandIcon } from '@/components/icons/brand-icons'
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
import { Badge } from '@/components/ui/badge'
import { useI18n } from '@/lib/i18n'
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
  const { t } = useI18n()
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
      <span className="inline-flex items-center gap-1.5 px-2 text-sm text-muted-foreground">
        <SparklesIcon className="size-4" />
        <span>{t.agent.unconfiguredModel}</span>
      </span>
    )
  }

  const activeOption =
    options.find(item => item.modelId === selectedModel || item.id === selectedModel) ?? options[0]
  const activeLabel = activeOption?.label || selectedModel || defaultModel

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
          aria-label={t.agent.selectModel}
          disabled={disabled}
          size="sm"
          tooltip={t.agent.selectModel}
          className="max-w-52 gap-1.5 text-sm"
        >
          <AiModelBrandIcon
            label={activeOption ? `${activeOption.providerName} ${activeOption.modelId} ${activeOption.label}` : activeLabel}
            protocol={activeOption?.protocol}
            colored
            className="size-4 shrink-0"
          />
          <span className="truncate font-mono text-sm">{activeLabel}</span>
          <ChevronDownIcon className="size-4 shrink-0 opacity-70" />
        </PromptInputButton>
      </ModelSelectorTrigger>
      <ModelSelectorContent title={t.agent.selectModel}>
        <div className="pr-10">
          <ModelSelectorInput
            aria-label={t.agent.searchModelsPlaceholder}
            placeholder={t.agent.searchModelsPlaceholder}
            value={query}
            onValueChange={setQuery}
          />
        </div>
        <ModelSelectorList>
          <ModelSelectorEmpty>{t.agent.noModelsFound}</ModelSelectorEmpty>
          <ModelSelectorGroup heading={t.agent.enabledModelsHeading}>
            {options.map(option => {
              const active = option.modelId === selectedModel || option.id === selectedModel
              return (
                <ModelSelectorItem
                  key={option.id}
                  value={`${option.label} ${option.modelId} ${option.providerName}`}
                  onSelect={() => handleChoose(option.id)}
                  className={active ? 'border border-border bg-accent/40 font-medium' : undefined}
                >
                  <AiModelBrandIcon
                    label={`${option.providerName} ${option.modelId} ${option.label}`}
                    protocol={option.protocol}
                    colored
                    className="size-4 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <ModelSelectorName className="truncate font-mono text-sm">
                      {option.label}
                    </ModelSelectorName>
                    <p className="truncate text-xs text-muted-foreground">
                      {option.providerName}
                      {option.isReasoning ? ` · ${t.agent.reasoningTag}` : ''}
                    </p>
                  </div>
                  {(option.isDefault || option.modelId === defaultModel) && (
                    <Badge variant="secondary" className="font-normal text-muted-foreground">
                      {t.common.defaultLabel}
                    </Badge>
                  )}
                  {active && <CheckIcon className="size-4 shrink-0" />}
                </ModelSelectorItem>
              )
            })}
          </ModelSelectorGroup>
        </ModelSelectorList>
      </ModelSelectorContent>
    </ModelSelector>
  )
}
