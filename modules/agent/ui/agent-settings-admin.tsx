'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Loader2Icon, RotateCcwIcon, SaveIcon, ShieldAlertIcon, StarIcon } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useActionFeedback, type FeedbackNotice } from '@/hooks/useActionFeedback'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import {
  AGENT_MAX_STEPS_GUARD,
  AGENT_WRITING_MEMORY_MAX_CHARS,
  type AgentModelConfig,
  type AgentQuotaPolicy,
  type AgentSettingsData,
} from '../model'
import {
  resetTodayPublicUsageAction,
  saveAgentQuotaPolicyAction,
  saveAgentWritingMemoryAction,
  setDefaultAgentModelAction,
  updateAgentModelAvailabilityAction,
} from '../server/actions/settings'

const DEFAULT_QUOTA_FORM: AgentQuotaPolicy = {
  publicChatEnabled: false,
  dailyRequestLimit: 120,
  dailyTokenLimit: 180_000,
  maxStepsPerRun: 4,
  cooldownSeconds: 15,
  trippedAt: null,
  trippedReason: null,
  updatedAt: '',
}

export function AgentSettingsAdmin({ initial }: { initial: AgentSettingsData }) {
  const router = useRouter()
  const { t, formatDateTime } = useI18n()
  const [settings, setSettings] = useState<AgentSettingsData>(initial)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const { notify: reportFeedback } = useActionFeedback()
  const [quotaForm, setQuotaForm] = useState<AgentQuotaPolicy>(() => ({
    ...DEFAULT_QUOTA_FORM,
    ...initial.quotaPolicy,
  }))
  const [writingMemory, setWritingMemory] = useState(initial.writingMemory ?? '')
  const [savingWritingMemory, setSavingWritingMemory] = useState(false)

  function setFeedback(next: FeedbackNotice | null) {
    if (next) reportFeedback(next)
  }

  function applySettings(next: AgentSettingsData) {
    setSettings(next)
    if (next.quotaPolicy) {
      setQuotaForm({ ...DEFAULT_QUOTA_FORM, ...next.quotaPolicy })
    }
    if (typeof next.writingMemory === 'string') {
      setWritingMemory(next.writingMemory)
    }
  }

  const providerMap = new Map(settings.providers.map(provider => [provider.id, provider]))
  const hasEnabledPublicModel = settings.models.some(model => {
    const parent = providerMap.get(model.providerId)
    return Boolean(parent?.enabled && model.enabled && model.publicEnabled)
  })
  const todayUsage = settings.todayGlobalUsage ?? { usageDate: '', requestCount: 0, tokenCount: 0 }

  async function handleToggleAvailability(
    model: AgentModelConfig,
    patch: { enabled?: boolean; publicEnabled?: boolean },
  ) {
    setBusyKey(`model-${model.id}`)
    setFeedback(null)
    try {
      const result = await updateAgentModelAvailabilityAction({
        id: model.id,
        enabled: patch.enabled ?? model.enabled,
        publicEnabled: patch.publicEnabled ?? model.publicEnabled,
      })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      applySettings(result.settings)
      setFeedback({ status: 'success', message: t.agentSettings.savedNamedFeedback(model.label || model.modelId) })
      router.refresh()
    } catch {
      setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
    } finally {
      setBusyKey(null)
    }
  }

  async function handleSetDefault(modelId: string) {
    setBusyKey(`default-${modelId}`)
    setFeedback(null)
    try {
      const result = await setDefaultAgentModelAction(modelId)
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      applySettings(result.settings)
      setFeedback({ status: 'success', message: result.message ?? t.agentSettings.defaultModelSet })
      router.refresh()
    } catch {
      setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
    } finally {
      setBusyKey(null)
    }
  }

  async function handleSaveQuotaPolicy() {
    setBusyKey('quota-policy')
    setFeedback(null)
    try {
      const result = await saveAgentQuotaPolicyAction({
        publicChatEnabled: quotaForm.publicChatEnabled,
        dailyRequestLimit: quotaForm.dailyRequestLimit,
        dailyTokenLimit: quotaForm.dailyTokenLimit,
        maxStepsPerRun: quotaForm.maxStepsPerRun,
        cooldownSeconds: quotaForm.cooldownSeconds,
      })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      applySettings(result.settings)
      setFeedback({ status: 'success', message: result.message ?? t.agentSettings.quotaSaved })
      router.refresh()
    } catch {
      setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
    } finally {
      setBusyKey(null)
    }
  }

  async function handleSaveWritingMemory() {
    setSavingWritingMemory(true)
    setFeedback(null)
    try {
      const result = await saveAgentWritingMemoryAction(writingMemory)
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      applySettings(result.settings)
      setFeedback({ status: 'success', message: result.message ?? t.agentSettings.writingMemorySaved })
      router.refresh()
    } catch {
      setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
    } finally {
      setSavingWritingMemory(false)
    }
  }

  async function handleResetTodayUsage(reenable: boolean) {
    setBusyKey(reenable ? 'reset-usage-reenable' : 'reset-usage')
    setFeedback(null)
    try {
      const result = await resetTodayPublicUsageAction({ reenable })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      applySettings(result.settings)
      setFeedback({ status: 'success', message: result.message ?? t.agentSettings.quotaSaved })
      router.refresh()
    } catch {
      setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div className="space-y-8">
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

        {settings.models.length === 0 ? (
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
            {settings.models.map(model => {
              const parentProvider = providerMap.get(model.providerId)
              const providerDisabled = parentProvider ? !parentProvider.enabled : false
              const busy = busyKey === `model-${model.id}` || busyKey === `default-${model.id}`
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
                        disabled={busy || busyKey !== null}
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
                        disabled={busy || busyKey !== null}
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
                        disabled={busy || busyKey !== null}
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

      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-medium">{t.agentSettings.writingMemoryHeading}</h2>
          <p className="text-sm text-muted-foreground">{t.agentSettings.writingMemoryDesc}</p>
        </div>

        <Card className="gap-4 text-sm">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="agent-writing-memory">{t.agentSettings.writingMemoryHeading}</Label>
              <span className="text-xs text-muted-foreground">
                {t.agentSettings.writingMemoryCount(writingMemory.length, AGENT_WRITING_MEMORY_MAX_CHARS)}
              </span>
            </div>
            <Textarea
              id="agent-writing-memory"
              rows={6}
              maxLength={AGENT_WRITING_MEMORY_MAX_CHARS}
              placeholder={t.agentSettings.writingMemoryPlaceholder}
              value={writingMemory}
              onChange={event => setWritingMemory(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">{t.agentSettings.writingMemoryPrivateNote}</p>
          </div>
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              disabled={savingWritingMemory || busyKey !== null}
              onClick={() => void handleSaveWritingMemory()}
            >
              {savingWritingMemory ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
              {savingWritingMemory ? t.agentSettings.writingMemorySavingBtn : t.agentSettings.writingMemorySaveBtn}
            </Button>
          </div>
        </Card>
      </section>

      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-medium">{t.agentSettings.visitorQuotaTitle}</h2>
          <p className="text-sm text-muted-foreground">{t.agentSettings.visitorQuotaDesc}</p>
        </div>

        <Card className="gap-4 text-sm">
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="public-chat-enabled" className="cursor-pointer font-medium">
              {t.agentSettings.visitorQuotaEnable}
            </Label>
            <Switch
              id="public-chat-enabled"
              checked={quotaForm.publicChatEnabled}
              onCheckedChange={checked =>
                setQuotaForm(current => ({ ...current, publicChatEnabled: checked }))
              }
            />
          </div>

          {!hasEnabledPublicModel && (
            <Alert>
              <AlertDescription className="text-muted-foreground">
                {t.agentSettings.noPublicModelsHint}
              </AlertDescription>
            </Alert>
          )}

          {quotaForm.trippedAt && (
            <Alert variant="destructive">
              <ShieldAlertIcon className="size-4" />
              <AlertDescription className="space-y-2">
                <p className="font-medium">{t.agentSettings.circuitTrippedTitle}</p>
                <p className="text-xs">
                  {t.agentSettings.circuitTrippedDesc(
                    quotaForm.trippedReason ?? 'limit reached',
                    formatDateTime(quotaForm.trippedAt),
                  )}
                </p>
              </AlertDescription>
            </Alert>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 px-4 py-3">
            <div className="space-y-0.5">
              <p className="font-medium">{t.agentSettings.todayGlobalUsageTitle}</p>
              <p className="text-xs text-muted-foreground">
                {t.agentSettings.todayGlobalUsageSummary(
                  todayUsage.requestCount,
                  quotaForm.dailyRequestLimit,
                  todayUsage.tokenCount.toLocaleString(),
                  quotaForm.dailyTokenLimit.toLocaleString(),
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busyKey !== null}
                onClick={() => void handleResetTodayUsage(false)}
              >
                <RotateCcwIcon />
                {t.agentSettings.resetUsageBtn}
              </Button>
              {quotaForm.trippedAt && (
                <Button
                  type="button"
                  size="sm"
                  disabled={busyKey !== null}
                  onClick={() => void handleResetTodayUsage(true)}
                >
                  {t.agentSettings.resetAndReenableBtn}
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="quota-daily-requests">{t.agentSettings.dailyRequests}</Label>
              <Input
                id="quota-daily-requests"
                type="number"
                min={1}
                max={100000}
                value={quotaForm.dailyRequestLimit}
                onChange={event =>
                  setQuotaForm(current => ({
                    ...current,
                    dailyRequestLimit: Number(event.target.value) || 1,
                  }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="quota-daily-tokens">{t.agentSettings.dailyTokens}</Label>
              <Input
                id="quota-daily-tokens"
                type="number"
                min={1000}
                max={50000000}
                step={1000}
                value={quotaForm.dailyTokenLimit}
                onChange={event =>
                  setQuotaForm(current => ({
                    ...current,
                    dailyTokenLimit: Number(event.target.value) || 1000,
                  }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="quota-max-steps">{t.agentSettings.maxSteps}</Label>
              <Input
                id="quota-max-steps"
                type="number"
                min={1}
                max={AGENT_MAX_STEPS_GUARD}
                value={quotaForm.maxStepsPerRun}
                onChange={event =>
                  setQuotaForm(current => ({
                    ...current,
                    maxStepsPerRun: Number(event.target.value) || 1,
                  }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="quota-cooldown">{t.agentSettings.cooldownSeconds}</Label>
              <Input
                id="quota-cooldown"
                type="number"
                min={0}
                max={300}
                value={quotaForm.cooldownSeconds}
                onChange={event =>
                  setQuotaForm(current => ({
                    ...current,
                    cooldownSeconds: Math.max(0, Number(event.target.value) || 0),
                  }))
                }
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              disabled={busyKey !== null}
              onClick={() => void handleSaveQuotaPolicy()}
            >
              {busyKey === 'quota-policy' ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
              {t.agentSettings.saveQuotaPolicy}
            </Button>
          </div>
        </Card>
      </section>

      <section className="space-y-3">
        <h2 className="font-medium">{t.agentSettings.recentRuns}</h2>
        {settings.recentRuns.length === 0 ? (
          <Card className="text-sm text-muted-foreground">{t.agentSettings.noRunsYet}</Card>
        ) : (
          <div className="overflow-x-auto rounded-2xl border">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">{t.agentSettings.runsModel}</th>
                  <th className="px-4 py-2.5 font-medium">{t.agentSettings.runsSteps}</th>
                  <th className="px-4 py-2.5 font-medium">{t.agentSettings.runsTokens}</th>
                  <th className="px-4 py-2.5 font-medium">{t.agentSettings.runsStoppedBy}</th>
                  <th className="px-4 py-2.5 font-medium">{t.agentSettings.runsTime}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {settings.recentRuns.map(run => (
                  <tr key={run.id} className="text-sm">
                    <td className="px-4 py-2.5 font-mono text-xs">{run.model}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{run.stepCount}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {run.inputTokens} / {run.outputTokens}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{run.stoppedBy}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{formatDateTime(run.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
