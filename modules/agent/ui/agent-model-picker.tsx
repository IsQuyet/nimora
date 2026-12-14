'use client'

import { useMemo, useState } from 'react'
import type { Route } from 'next'
import Link from 'next/link'
import { ArrowUpRightIcon, CheckIcon, ChevronDownIcon, SparklesIcon } from 'lucide-react'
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
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import type { AgentModelOption } from '../model'

/**
 * 基于 `@ai-elements/model-selector` 的纯模型切换器。
 * 未配置模型时仍保持可点击探索，管理员可在弹层空态内一键跳转至系统配置页。
 */
export function AgentModelPicker({
  defaultModel,
  selectedModel,
  models = [],
  configured,
  disabled = false,
  configureHref,
  onSelectModel,
}: {
  defaultModel: string
  selectedModel: string
  models?: AgentModelOption[]
  configured: boolean
  disabled?: boolean
  configureHref?: Route
  onSelectModel: (model: string) => void
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const options = useMemo<AgentModelOption[]>(() => {
    if (!configured) return []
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
  }, [configured, models, defaultModel, selectedModel])

  function handleChoose(nextModel: string) {
    onSelectModel(nextModel)
    setOpen(false)
    setQuery('')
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
          {configured && activeOption ? (
            <>
              <AiModelBrandIcon
                label={`${activeOption.providerName} ${activeOption.modelId} ${activeOption.label}`}
                protocol={activeOption.protocol}
                colored
                className="size-4 shrink-0"
              />
              <span className="truncate font-mono text-sm">{activeLabel}</span>
            </>
          ) : (
            <>
              <SparklesIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate text-sm text-muted-foreground">
                {t.agent.unconfiguredModel}
              </span>
            </>
          )}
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
          <ModelSelectorEmpty className="space-y-3 py-6">
            <p className="text-sm text-muted-foreground">{t.agent.noModelsFound}</p>
            {configureHref && (
              <Button asChild size="sm" variant="outline">
                <Link href={configureHref} onClick={() => setOpen(false)}>
                  <span>{t.agent.configureModelsAction}</span>
                  <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            )}
          </ModelSelectorEmpty>
          {options.length > 0 && (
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
          )}
        </ModelSelectorList>
      </ModelSelectorContent>
    </ModelSelector>
  )
}
