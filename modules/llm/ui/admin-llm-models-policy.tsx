'use client'

import { useState } from 'react'
import Link from 'next/link'
import { StarIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useActionFeedback, type FeedbackNotice } from '@/hooks/useActionFeedback'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { notifyAgentSettingsUpdated } from '@/lib/writing-context-bridge'
import type { LlmModelConfig, LlmProviderSummary } from '../model'
import {
  setDefaultLlmModelAction,
  updateLlmModelAvailabilityAction,
} from '../server/actions/model-policy'

export function AdminLlmModelsPolicy({
  initialProviders,
  initialModels,
}: {
  initialProviders: LlmProviderSummary[]
  initialModels: LlmModelConfig[]
}) {
  const { t } = useI18n()
  const { notify: reportFeedback } = useActionFeedback()
  const [providers, setProviders] = useState<LlmProviderSummary[]>(initialProviders)
  const [models, setModels] = useState<LlmModelConfig[]>(initialModels)
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(() => new Set())

  function setFeedback(next: FeedbackNotice | null) {
    if (next) reportFeedback(next)
  }

  function withBusyKey<T>(key: string, task: () => Promise<T>): Promise<T> {
    setBusyKeys(prev => {
      const next = new Set(prev)
      next.add(key)
      return next
    })
    return task().finally(() => {
      setBusyKeys(prev => {
        if (!prev.has(key)) return prev
        const next = new Set(prev)
        next.delete(key)
        return next
      })
    })
  }

  const providerMap = new Map(providers.map(provider => [provider.id, provider]))

  async function handleToggleAvailability(
    model: LlmModelConfig,
    patch: { enabled?: boolean; publicEnabled?: boolean },
  ) {
    setFeedback(null)
    await withBusyKey(`model-${model.id}`, async () => {
      try {
        const result = await updateLlmModelAvailabilityAction({
          id: model.id,
          enabled: patch.enabled ?? model.enabled,
          publicEnabled: patch.publicEnabled ?? model.publicEnabled,
        })
        if (result.status === 'error') {
          setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
          return
        }
        setProviders(result.providers)
        setModels(result.models)
        setFeedback({ status: 'success', message: t.agentSettings.savedNamedFeedback(model.label || model.modelId) })
        notifyAgentSettingsUpdated()
      } catch {
        setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
      }
    })
  }

  async function handleSetDefault(modelId: string) {
    setFeedback(null)
    await withBusyKey(`default-${modelId}`, async () => {
      try {
        const result = await setDefaultLlmModelAction(modelId)
        if (result.status === 'error') {
          setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
          return
        }
        setProviders(result.providers)
        setModels(result.models)
        setFeedback({ status: 'success', message: result.message ?? t.agentSettings.defaultModelSet })
        notifyAgentSettingsUpdated()
      } catch {
        setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
      }
    })
  }

  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h2 className="font-medium">{t.agentSettings.modelsPolicyHeading}</h2>
        <p className="text-sm text-muted-foreground">
          {t.agentSettings.modelsReadOnlyHint}{' '}
          <Link href={routes.admin.settingsSystem} className="font-medium text-foreground underline underline-offset-4">
            {t.admin.settingsSystem}
          </Link>
        </p>
      </div>

      {models.length === 0 ? (
        <Card className="gap-2 text-sm text-muted-foreground">
          <p>{t.agentSettings.noProvidersHint}</p>
          <div>
            <Button asChild size="sm" variant="outline">
              <Link href={routes.admin.settingsSystem}>{t.admin.settingsSystem}</Link>
            </Button>
          </div>
        </Card>
      ) : (
        <ul className="divide-y rounded-2xl border">
          {models.map(model => {
            const parentProvider = providerMap.get(model.providerId)
            const providerDisabled = parentProvider ? !parentProvider.enabled : false
            const rowBusy = busyKeys.has(`model-${model.id}`) || busyKeys.has(`default-${model.id}`)
            return (
              <li
                key={model.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-sm"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{model.label || model.modelId}</span>
                    <code className="text-xs text-muted-foreground">{model.modelId}</code>
                    {model.isDefault && (
                      <Badge variant="default" className="gap-1 font-normal">
                        <StarIcon className="size-3" />
                        {t.agentSettings.defaultBadge}
                      </Badge>
                    )}
                    {providerDisabled && (
                      <Badge variant="outline" className="font-normal text-muted-foreground">
                        {t.agentSettings.disabledBadge}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{model.providerName}</p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-2">
                    <Switch
                      id={`agent-model-enabled-${model.id}`}
                      checked={model.enabled}
                      disabled={rowBusy}
                      onCheckedChange={checked =>
                        void handleToggleAvailability(model, { enabled: checked })
                      }
                    />
                    <Label
                      htmlFor={`agent-model-enabled-${model.id}`}
                      className="cursor-pointer font-normal"
                    >
                      {t.agentSettings.enabledLabel}
                    </Label>
                  </div>

                  <div className="flex items-center gap-2">
                    <Switch
                      id={`agent-model-public-${model.id}`}
                      checked={model.publicEnabled}
                      disabled={rowBusy}
                      onCheckedChange={checked =>
                        void handleToggleAvailability(model, { publicEnabled: checked })
                      }
                    />
                    <Label
                      htmlFor={`agent-model-public-${model.id}`}
                      className="cursor-pointer font-normal"
                    >
                      {t.agentSettings.publicAccessLabel}
                    </Label>
                  </div>

                  {!model.isDefault && model.enabled && !providerDisabled && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={rowBusy}
                      onClick={() => void handleSetDefault(model.id)}
                    >
                      {t.agentSettings.setDefault}
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
