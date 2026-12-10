'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2Icon, RotateCcwIcon, SaveIcon, ShieldAlertIcon } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useActionFeedback, type FeedbackNotice } from '@/hooks/useActionFeedback'
import { useI18n } from '@/lib/i18n'
import { AGENT_MAX_STEPS_GUARD } from '@/modules/agent/model'
import {
  AGENT_WRITING_MEMORY_MAX_CHARS,
  DEFAULT_AGENT_PUBLIC_POLICY,
  type AgentPolicySettingsData,
  type AgentPublicPolicy,
} from '../model'
import {
  resetTodayPublicUsageAction,
  saveAgentPublicPolicyAction,
  saveAgentWritingMemoryAction,
} from '../server/actions/policy'

const DEFAULT_POLICY_FORM: AgentPublicPolicy = {
  ...DEFAULT_AGENT_PUBLIC_POLICY,
  updatedAt: '',
}

export function AgentPolicyAdmin({
  initial,
  hasEnabledPublicModel,
}: {
  initial: AgentPolicySettingsData
  hasEnabledPublicModel: boolean
}) {
  const router = useRouter()
  const { t, formatDateTime } = useI18n()
  const [data, setData] = useState<AgentPolicySettingsData>(initial)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const { notify: reportFeedback } = useActionFeedback()
  const [policyForm, setPolicyForm] = useState<AgentPublicPolicy>(() => ({
    ...DEFAULT_POLICY_FORM,
    ...initial.policy,
  }))
  const [writingMemory, setWritingMemory] = useState(initial.writingMemory ?? '')
  const [savingWritingMemory, setSavingWritingMemory] = useState(false)

  function setFeedback(next: FeedbackNotice | null) {
    if (next) reportFeedback(next)
  }

  function applyData(next: AgentPolicySettingsData) {
    setData(next)
    setPolicyForm({ ...DEFAULT_POLICY_FORM, ...next.policy })
    setWritingMemory(next.writingMemory)
  }

  async function handleSavePolicy() {
    setBusyKey('quota-policy')
    setFeedback(null)
    try {
      const result = await saveAgentPublicPolicyAction({
        publicChatEnabled: policyForm.publicChatEnabled,
        dailyRequestLimit: policyForm.dailyRequestLimit,
        dailyTokenLimit: policyForm.dailyTokenLimit,
        maxStepsPerRun: policyForm.maxStepsPerRun,
      })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      applyData(result.data)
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
      applyData(result.data)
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
      applyData(result.data)
      setFeedback({ status: 'success', message: result.message ?? t.agentSettings.quotaSaved })
      router.refresh()
    } catch {
      setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
    } finally {
      setBusyKey(null)
    }
  }

  const todayUsage = data.todayGlobalUsage

  return (
    <>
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
              checked={policyForm.publicChatEnabled}
              onCheckedChange={checked =>
                setPolicyForm(current => ({ ...current, publicChatEnabled: checked }))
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

          {policyForm.trippedAt && (
            <Alert variant="destructive">
              <ShieldAlertIcon className="size-4" />
              <AlertDescription className="space-y-2">
                <p className="font-medium">{t.agentSettings.circuitTrippedTitle}</p>
                <p className="text-xs">
                  {t.agentSettings.circuitTrippedDesc(
                    policyForm.trippedReason ?? 'limit reached',
                    formatDateTime(policyForm.trippedAt),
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
                  policyForm.dailyRequestLimit,
                  todayUsage.tokenCount.toLocaleString(),
                  policyForm.dailyTokenLimit.toLocaleString(),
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
              {policyForm.trippedAt && (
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

          <div className="grid grid-cols-12 gap-3 sm:gap-4">
            <div className="col-span-6 space-y-1.5 sm:col-span-4">
              <Label htmlFor="quota-daily-requests">{t.agentSettings.dailyRequests}</Label>
              <Input
                id="quota-daily-requests"
                type="number"
                min={1}
                max={100000}
                value={policyForm.dailyRequestLimit}
                onChange={event =>
                  setPolicyForm(current => ({
                    ...current,
                    dailyRequestLimit: Number(event.target.value) || 1,
                  }))
                }
              />
            </div>

            <div className="col-span-6 space-y-1.5 sm:col-span-4">
              <Label htmlFor="quota-max-steps">{t.agentSettings.maxSteps}</Label>
              <Input
                id="quota-max-steps"
                type="number"
                min={1}
                max={AGENT_MAX_STEPS_GUARD}
                value={policyForm.maxStepsPerRun}
                onChange={event =>
                  setPolicyForm(current => ({
                    ...current,
                    maxStepsPerRun: Number(event.target.value) || 1,
                  }))
                }
              />
            </div>

            <div className="col-span-12 space-y-1.5 sm:col-span-4">
              <Label htmlFor="quota-daily-tokens">{t.agentSettings.dailyTokens}</Label>
              <Input
                id="quota-daily-tokens"
                type="number"
                min={1000}
                max={50000000}
                step={1000}
                value={policyForm.dailyTokenLimit}
                onChange={event =>
                  setPolicyForm(current => ({
                    ...current,
                    dailyTokenLimit: Number(event.target.value) || 1000,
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
              onClick={() => void handleSavePolicy()}
            >
              {busyKey === 'quota-policy' ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
              {t.agentSettings.saveQuotaPolicy}
            </Button>
          </div>
        </Card>
      </section>

      <section className="space-y-3">
        <h2 className="font-medium">{t.agentSettings.recentRuns}</h2>
        {data.recentRuns.length === 0 ? (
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
                {data.recentRuns.map(run => (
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
    </>
  )
}
