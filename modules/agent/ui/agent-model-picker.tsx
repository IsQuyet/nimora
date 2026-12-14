'use client'

import { useMemo, useState } from 'react'
import type { Route } from 'next'
import Link from 'next/link'
import { ArrowUpRightIcon, BrainIcon, CheckIcon, ChevronDownIcon, SparklesIcon } from 'lucide-react'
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
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useI18n } from '@/lib/i18n'
import {
  AGENT_REASONING_LEVELS,
  DEFAULT_AGENT_REASONING,
  type AgentModelOption,
  type AgentReasoningLevel,
} from '../model'

/**
 * 基于 `@ai-elements/model-selector` 的模型与思考强度选择器：
 * - 弹层内按供应商分组展示已启用模型；
 * - 底部内置分段式思考强度切换，触发按钮紧凑展示“模型名 + 当前强度”；
 * - 未配置模型时仍保持可点击探索，管理员可在弹层空态内一键跳转至系统配置页。
 */
export function AgentModelPicker({
  defaultModel,
  selectedModel,
  models = [],
  configured,
  disabled = false,
  configureHref,
  reasoning = DEFAULT_AGENT_REASONING,
  onSelectModel,
  onSelectReasoning,
}: {
  defaultModel: string
  selectedModel: string
  models?: AgentModelOption[]
  configured: boolean
  disabled?: boolean
  configureHref?: Route
  reasoning?: AgentReasoningLevel
  onSelectModel: (model: string) => void
  onSelectReasoning?: (level: AgentReasoningLevel) => void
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
        providerName: t.agent.enabledModelsHeading,
        protocol: 'openai-responses',
        modelId: fallbackId,
        label: fallbackId,
        isDefault: true,
      },
    ]
  }, [configured, models, defaultModel, selectedModel, t.agent.enabledModelsHeading])

  const groupedOptions = useMemo(() => {
    const groups = new Map<string, { key: string; heading: string; items: AgentModelOption[] }>()
    for (const option of options) {
      const key = option.providerId || option.providerName
      const existing = groups.get(key)
      if (existing) {
        existing.items.push(option)
      } else {
        groups.set(key, {
          key,
          heading: option.providerName || t.agent.enabledModelsHeading,
          items: [option],
        })
      }
    }
    return Array.from(groups.values())
  }, [options, t.agent.enabledModelsHeading])

  function handleChoose(nextModel: string) {
    onSelectModel(nextModel)
    setOpen(false)
    setQuery('')
  }

  const activeOption =
    options.find(item => item.modelId === selectedModel || item.id === selectedModel) ?? options[0]
  const activeLabel = activeOption?.label || selectedModel || defaultModel
  const activeReasoningLabel = t.agent.reasoningLevels[reasoning]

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
          className="max-w-64 gap-1.5 text-sm"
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
              {onSelectReasoning && (
                <span className="shrink-0 text-xs font-normal text-muted-foreground">
                  {activeReasoningLabel}
                </span>
              )}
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
          {groupedOptions.map(group => (
            <ModelSelectorGroup key={group.key} heading={group.heading}>
              {group.items.map(option => {
                const active = option.modelId === selectedModel || option.id === selectedModel
                const showModelIdSubtitle = option.label !== option.modelId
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
                      {showModelIdSubtitle && (
                        <p className="truncate font-mono text-xs text-muted-foreground">
                          {option.modelId}
                        </p>
                      )}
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
          ))}
        </ModelSelectorList>
        {configured && options.length > 0 && onSelectReasoning && (
          <div className="flex items-center justify-between gap-3 border-t bg-muted/20 px-3 py-2.5">
            <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <BrainIcon className="size-3.5 shrink-0" aria-hidden="true" />
              {t.agent.reasoningEffortLabel}
            </span>
            <ToggleGroup
              type="single"
              variant="segmented"
              value={reasoning}
              aria-label={t.agent.reasoningEffortLabel}
              onValueChange={next => {
                if (next && AGENT_REASONING_LEVELS.includes(next as AgentReasoningLevel)) {
                  onSelectReasoning(next as AgentReasoningLevel)
                }
              }}
              className="h-8"
            >
              {AGENT_REASONING_LEVELS.map(level => (
                <ToggleGroupItem
                  key={level}
                  value={level}
                  className="px-2.5 text-xs"
                >
                  {t.agent.reasoningLevels[level]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        )}
      </ModelSelectorContent>
    </ModelSelector>
  )
}
