'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  CheckCircle2Icon,
  ExternalLinkIcon,
  Loader2Icon,
  PencilIcon,
  PlugZapIcon,
  PlusIcon,
  SaveIcon,
  StarIcon,
  Trash2Icon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/primitives/field'
import { routes } from '@/lib/routes'
import type { ManagedUserSummary } from '@/modules/auth/model'
import { setUserControlStatusAction } from '@/modules/auth/server/actions/users'
import {
  AGENT_PROTOCOLS,
  type AgentModelConfig,
  type AgentProtocol,
  type AgentProviderPublic,
  type AgentQuotaPolicyInput,
  type AgentSettingsData,
} from '../model'
import {
  deleteAgentModelAction,
  deleteAgentProviderAction,
  importAgentModelsAction,
  saveAgentModelAction,
  saveAgentProviderAction,
  saveAgentQuotaPolicyAction,
  setDefaultAgentModelAction,
  testAgentProviderAction,
} from '../server/actions/settings'

const OFFICIAL_SLOTS = [
  {
    key: 'openai',
    name: 'OpenAI',
    protocol: 'openai-responses',
    keyPlaceholder: 'sk-...',
    consoleUrl: 'https://platform.openai.com/api-keys',
  },
  {
    key: 'anthropic',
    name: 'Anthropic',
    protocol: 'anthropic',
    keyPlaceholder: 'sk-ant-...',
    consoleUrl: 'https://console.anthropic.com/settings/keys',
  },
  {
    key: 'google',
    name: 'Google',
    protocol: 'google',
    keyPlaceholder: 'AIza...',
    consoleUrl: 'https://aistudio.google.com/apikey',
  },
] as const

type OfficialSlotKey = (typeof OFFICIAL_SLOTS)[number]['key']

const PROTOCOL_LABELS: Record<AgentProtocol, string> = {
  'openai-chat': 'OpenAI Chat Completions',
  'openai-responses': 'OpenAI Responses',
  anthropic: 'Anthropic Messages',
  google: 'Google Generative AI',
}

const PROTOCOL_KEY_PLACEHOLDERS: Record<AgentProtocol, string> = {
  'openai-chat': 'sk-...',
  'openai-responses': 'sk-...',
  anthropic: 'sk-ant-...',
  google: 'AIza...',
}

const PROTOCOL_URL_PLACEHOLDERS: Record<AgentProtocol, string> = {
  'openai-chat': 'https://.../v1',
  'openai-responses': 'https://.../v1',
  anthropic: 'https://.../v1',
  google: 'https://.../v1beta',
}

type FeedbackState = {
  status: 'success' | 'error'
  message: string
  signInRequired?: boolean
}

type CustomProviderDraft = {
  id?: string
  name: string
  protocol: AgentProtocol
  baseUrl: string
  apiKey: string
  hasExistingKey: boolean
  apiKeyMask: string
  enabled: boolean
  statelessStore: boolean
}

type OfficialDraft = {
  apiKey: string
  enabledOverride?: boolean
  discoveredModels: string[]
  selectedModels: Set<string>
}

function emptyCustomDraft(): CustomProviderDraft {
  return {
    name: '',
    protocol: 'openai-chat',
    baseUrl: '',
    apiKey: '',
    hasExistingKey: false,
    apiKeyMask: '',
    enabled: true,
    statelessStore: false,
  }
}

function emptyOfficialDrafts(): Record<OfficialSlotKey, OfficialDraft> {
  return {
    openai: { apiKey: '', discoveredModels: [], selectedModels: new Set() },
    anthropic: { apiKey: '', discoveredModels: [], selectedModels: new Set() },
    google: { apiKey: '', discoveredModels: [], selectedModels: new Set() },
  }
}

function DiscoveredModelList({
  models,
  selected,
  importing,
  disabledImport,
  onToggle,
  onImport,
}: {
  models: string[]
  selected: Set<string>
  importing: boolean
  disabledImport: boolean
  onToggle: (modelId: string) => void
  onImport: () => void
}) {
  if (models.length === 0) return null

  return (
    <div className="space-y-3 rounded-xl border bg-muted/20 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-foreground">{models.length} models</span>
        <Button
          type="button"
          size="sm"
          disabled={importing || disabledImport || selected.size === 0}
          onClick={onImport}
        >
          {importing ? 'Importing…' : `Import (${selected.size})`}
        </Button>
      </div>
      <div className="grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
        {models.map(modelId => (
          <label
            key={modelId}
            className="flex cursor-pointer items-center gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-xs"
          >
            <input
              type="checkbox"
              checked={selected.has(modelId)}
              onChange={() => onToggle(modelId)}
              className="size-3.5 accent-primary"
            />
            <span className="truncate font-mono">{modelId}</span>
          </label>
        ))}
      </div>
    </div>
  )
}

const DEFAULT_QUOTA_FORM: AgentQuotaPolicyInput = {
  publicChatEnabled: false,
  dailyRequestLimit: 20,
  dailyTokenLimit: 50000,
  maxStepsPerRun: 8,
  cooldownSeconds: 5,
}

export function AgentSettingsAdmin({
  initial,
  initialUsers = [],
}: {
  initial: AgentSettingsData
  initialUsers?: ManagedUserSummary[]
}) {
  const router = useRouter()
  const [data, setData] = useState<AgentSettingsData>(initial)
  const [users, setUsers] = useState<ManagedUserSummary[]>(initialUsers)
  const [quotaDraft, setQuotaDraft] = useState<AgentQuotaPolicyInput>(() =>
    initial.quotaPolicy
      ? {
          publicChatEnabled: initial.quotaPolicy.publicChatEnabled,
          dailyRequestLimit: initial.quotaPolicy.dailyRequestLimit,
          dailyTokenLimit: initial.quotaPolicy.dailyTokenLimit,
          maxStepsPerRun: initial.quotaPolicy.maxStepsPerRun,
          cooldownSeconds: initial.quotaPolicy.cooldownSeconds,
        }
      : DEFAULT_QUOTA_FORM,
  )

  const [officialDrafts, setOfficialDrafts] = useState<Record<OfficialSlotKey, OfficialDraft>>(
    () => emptyOfficialDrafts(),
  )
  const [customDraft, setCustomDraft] = useState<CustomProviderDraft>(() => emptyCustomDraft())
  const [showCustomForm, setShowCustomForm] = useState(false)
  const [customDiscovered, setCustomDiscovered] = useState<string[]>([])
  const [customSelected, setCustomSelected] = useState<Set<string>>(() => new Set())

  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [manualProviderId, setManualProviderId] = useState<string>(() => initial.providers[0]?.id ?? '')
  const [manualModelId, setManualModelId] = useState('')
  const [manualLabel, setManualLabel] = useState('')
  const [manualReasoning, setManualReasoning] = useState(false)
  const [feedback, setFeedback] = useState<FeedbackState | null>(null)

  const { officialMatches, thirdPartyProviders } = useMemo(() => {
    const matchedIds = new Set<string>()
    const matches: Partial<Record<OfficialSlotKey, AgentProviderPublic>> = {}

    for (const slot of OFFICIAL_SLOTS) {
      const match = data.providers.find(
        provider => !provider.baseUrl && provider.protocol === slot.protocol && !matchedIds.has(provider.id),
      )
      if (match) {
        matches[slot.key] = match
        matchedIds.add(match.id)
      }
    }

    const others = data.providers.filter(provider => !matchedIds.has(provider.id))
    return { officialMatches: matches, thirdPartyProviders: others }
  }, [data.providers])

  function syncSettings(next: AgentSettingsData, message?: string) {
    setData(next)
    if (next.quotaPolicy) {
      setQuotaDraft({
        publicChatEnabled: next.quotaPolicy.publicChatEnabled,
        dailyRequestLimit: next.quotaPolicy.dailyRequestLimit,
        dailyTokenLimit: next.quotaPolicy.dailyTokenLimit,
        maxStepsPerRun: next.quotaPolicy.maxStepsPerRun,
        cooldownSeconds: next.quotaPolicy.cooldownSeconds,
      })
    }
    if (!next.providers.some(item => item.id === manualProviderId)) {
      setManualProviderId(next.providers[0]?.id ?? '')
    }
    if (message) {
      setFeedback({ status: 'success', message })
    }
    window.dispatchEvent(new CustomEvent('nimora:agent-settings-updated'))
    router.refresh()
  }

  function updateOfficialDraft(slotKey: OfficialSlotKey, updater: (draft: OfficialDraft) => OfficialDraft) {
    setOfficialDrafts(current => ({
      ...current,
      [slotKey]: updater(current[slotKey]),
    }))
  }

  async function saveOfficialProvider(slot: (typeof OFFICIAL_SLOTS)[number]): Promise<AgentProviderPublic | null> {
    const existing = officialMatches[slot.key]
    const draft = officialDrafts[slot.key]
    const apiKey = draft.apiKey.trim()
    if (!existing && !apiKey) return null

    const result = await saveAgentProviderAction({
      id: existing?.id,
      name: slot.name,
      protocol: slot.protocol,
      baseUrl: '',
      ...(apiKey ? { apiKey } : {}),
      enabled: draft.enabledOverride ?? existing?.enabled ?? true,
      statelessStore: false,
    })

    if (result.status === 'error') {
      setFeedback({
        status: 'error',
        message: result.message,
        signInRequired: result.signInRequired,
      })
      return null
    }

    updateOfficialDraft(slot.key, current => ({
      ...current,
      apiKey: '',
      enabledOverride: undefined,
    }))
    setManualProviderId(prev => prev || result.provider.id)
    syncSettings(result.settings, `Saved ${slot.name}.`)
    return result.provider
  }

  async function handleSaveOfficial(slot: (typeof OFFICIAL_SLOTS)[number]) {
    setBusyKey(`official-save-${slot.key}`)
    setFeedback(null)
    try {
      await saveOfficialProvider(slot)
    } finally {
      setBusyKey(null)
    }
  }

  async function handleFetchOfficial(slot: (typeof OFFICIAL_SLOTS)[number]) {
    setBusyKey(`official-fetch-${slot.key}`)
    setFeedback(null)
    try {
      const existing = officialMatches[slot.key]
      const draft = officialDrafts[slot.key]
      const result = await testAgentProviderAction({
        providerId: existing?.id,
        protocol: slot.protocol,
        baseUrl: '',
        apiKey: draft.apiKey.trim() || undefined,
      })
      if (!result.ok) {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      updateOfficialDraft(slot.key, current => ({
        ...current,
        discoveredModels: result.models,
        selectedModels: new Set(),
      }))
      setFeedback({ status: 'success', message: result.message })
    } finally {
      setBusyKey(null)
    }
  }

  async function handleImportOfficial(slot: (typeof OFFICIAL_SLOTS)[number]) {
    const draft = officialDrafts[slot.key]
    if (draft.selectedModels.size === 0) return

    setBusyKey(`official-import-${slot.key}`)
    setFeedback(null)
    try {
      let providerId = officialMatches[slot.key]?.id
      if (!providerId) {
        const saved = await saveOfficialProvider(slot)
        if (!saved) return
        providerId = saved.id
      }
      const result = await importAgentModelsAction({
        providerId,
        modelIds: Array.from(draft.selectedModels),
      })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      updateOfficialDraft(slot.key, current => ({ ...current, selectedModels: new Set() }))
      syncSettings(result.settings, result.message)
    } finally {
      setBusyKey(null)
    }
  }

  async function handleDeleteProvider(provider: AgentProviderPublic) {
    setBusyKey(`delete-provider-${provider.id}`)
    setFeedback(null)
    try {
      const result = await deleteAgentProviderAction(provider.id)
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      if (customDraft.id === provider.id) {
        setCustomDraft(emptyCustomDraft())
        setCustomDiscovered([])
        setCustomSelected(new Set())
        setShowCustomForm(false)
      }
      for (const slot of OFFICIAL_SLOTS) {
        if (officialMatches[slot.key]?.id === provider.id) {
          updateOfficialDraft(slot.key, () => ({
            apiKey: '',
            enabledOverride: undefined,
            discoveredModels: [],
            selectedModels: new Set(),
          }))
        }
      }
      syncSettings(result.settings, result.message)
    } finally {
      setBusyKey(null)
    }
  }

  function startEditCustomProvider(provider: AgentProviderPublic) {
    setCustomDraft({
      id: provider.id,
      name: provider.name,
      protocol: provider.protocol,
      baseUrl: provider.baseUrl,
      apiKey: '',
      hasExistingKey: provider.hasApiKey,
      apiKeyMask: provider.apiKeyMask,
      enabled: provider.enabled,
      statelessStore: provider.statelessStore,
    })
    setCustomDiscovered([])
    setCustomSelected(new Set())
    setShowCustomForm(true)
    setFeedback(null)
  }

  async function saveCustomProvider(): Promise<AgentProviderPublic | null> {
    const result = await saveAgentProviderAction({
      id: customDraft.id,
      name: customDraft.name.trim(),
      protocol: customDraft.protocol,
      baseUrl: customDraft.baseUrl.trim(),
      ...(customDraft.apiKey.trim() ? { apiKey: customDraft.apiKey.trim() } : {}),
      enabled: customDraft.enabled,
      statelessStore: customDraft.protocol === 'openai-responses' ? customDraft.statelessStore : false,
    })
    if (result.status === 'error') {
      setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
      return null
    }
    setManualProviderId(result.provider.id)
    setCustomDraft(current => ({
      ...current,
      id: result.provider.id,
      apiKey: '',
      hasExistingKey: true,
      apiKeyMask: result.provider.apiKeyMask,
    }))
    syncSettings(result.settings, `Saved ${result.provider.name}.`)
    return result.provider
  }

  async function handleSaveCustom() {
    setBusyKey('custom-save')
    setFeedback(null)
    try {
      await saveCustomProvider()
    } finally {
      setBusyKey(null)
    }
  }

  async function handleFetchCustom() {
    setBusyKey('custom-fetch')
    setFeedback(null)
    try {
      const result = await testAgentProviderAction({
        providerId: customDraft.id,
        protocol: customDraft.protocol,
        baseUrl: customDraft.baseUrl.trim(),
        apiKey: customDraft.apiKey.trim() || undefined,
      })
      if (!result.ok) {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      setCustomDiscovered(result.models)
      setCustomSelected(new Set())
      setFeedback({ status: 'success', message: result.message })
    } finally {
      setBusyKey(null)
    }
  }

  async function handleImportCustom() {
    if (customSelected.size === 0) return
    setBusyKey('custom-import')
    setFeedback(null)
    try {
      let providerId = customDraft.id
      if (!providerId) {
        const saved = await saveCustomProvider()
        if (!saved) return
        providerId = saved.id
      }
      const result = await importAgentModelsAction({
        providerId,
        modelIds: Array.from(customSelected),
      })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      setCustomSelected(new Set())
      syncSettings(result.settings, result.message)
    } finally {
      setBusyKey(null)
    }
  }

  async function handleAddManualModel() {
    if (!manualProviderId || !manualModelId.trim()) return
    setBusyKey('model-add')
    setFeedback(null)
    try {
      const result = await saveAgentModelAction({
        providerId: manualProviderId,
        modelId: manualModelId.trim(),
        label: manualLabel.trim(),
        isReasoning: manualReasoning,
        isDefault: data.models.length === 0,
        enabled: true,
        publicEnabled: false,
        sortOrder: data.models.length,
      })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      setManualModelId('')
      setManualLabel('')
      setManualReasoning(false)
      syncSettings(result.settings, `Added ${result.model.modelId}.`)
    } finally {
      setBusyKey(null)
    }
  }

  async function toggleModelFlag(model: AgentModelConfig, field: 'isReasoning' | 'enabled' | 'publicEnabled') {
    setBusyKey(model.id)
    setFeedback(null)
    try {
      const result = await saveAgentModelAction({
        id: model.id,
        providerId: model.providerId,
        modelId: model.modelId,
        label: model.label,
        isReasoning: field === 'isReasoning' ? !model.isReasoning : model.isReasoning,
        isDefault: model.isDefault,
        enabled: field === 'enabled' ? !model.enabled : model.enabled,
        publicEnabled: field === 'publicEnabled' ? !model.publicEnabled : model.publicEnabled,
        sortOrder: model.sortOrder,
      })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      syncSettings(result.settings)
    } finally {
      setBusyKey(null)
    }
  }

  async function handleSaveQuotaPolicy() {
    setBusyKey('quota-save')
    setFeedback(null)
    try {
      const result = await saveAgentQuotaPolicyAction(quotaDraft)
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      syncSettings(result.settings, result.message)
    } finally {
      setBusyKey(null)
    }
  }

  async function handleToggleUserBlock(target: ManagedUserSummary) {
    setBusyKey(`user-${target.id}`)
    setFeedback(null)
    try {
      const nextStatus = target.status === 'blocked' ? 'active' : 'blocked'
      const result = await setUserControlStatusAction({
        userId: target.id,
        status: nextStatus,
      })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      setUsers(current => current.map(item => (item.id === result.user.id ? result.user : item)))
      setFeedback({
        status: 'success',
        message: nextStatus === 'blocked' ? `Blocked ${target.name}.` : `Unblocked ${target.name}.`,
      })
      router.refresh()
    } finally {
      setBusyKey(null)
    }
  }

  async function handleSetDefault(model: AgentModelConfig) {
    setBusyKey(model.id)
    setFeedback(null)
    try {
      const result = await setDefaultAgentModelAction(model.id)
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      syncSettings(result.settings, result.message)
    } finally {
      setBusyKey(null)
    }
  }

  async function handleDeleteModel(model: AgentModelConfig) {
    setBusyKey(model.id)
    setFeedback(null)
    try {
      const result = await deleteAgentModelAction(model.id)
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      syncSettings(result.settings, result.message)
    } finally {
      setBusyKey(null)
    }
  }

  const manualProvider = data.providers.find(provider => provider.id === manualProviderId)

  return (
    <div className="space-y-8">
      {!data.encryptionReady && (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          AUTH_SECRET is not configured, so provider API keys cannot be saved.
        </p>
      )}

      {feedback && (
        <div
          role={feedback.status === 'error' ? 'alert' : 'status'}
          className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border px-4 py-3 text-sm ${
            feedback.status === 'error'
              ? 'border-destructive/40 bg-destructive/5 text-destructive'
              : 'bg-muted/50 text-foreground'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {feedback.status === 'success' && <CheckCircle2Icon className="size-4 shrink-0" />}
            {feedback.message}
          </span>
          {feedback.signInRequired && (
            <Button asChild size="sm" variant="outline">
              <Link href={routes.admin.login}>Sign in</Link>
            </Button>
          )}
        </div>
      )}

      {/* 三个官方入口 */}
      <section className="space-y-4">
        <h2 className="font-medium">Official providers</h2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {OFFICIAL_SLOTS.map(slot => {
            const existing = officialMatches[slot.key]
            const draft = officialDrafts[slot.key]
            const enabled = draft.enabledOverride ?? existing?.enabled ?? true
            const fetching = busyKey === `official-fetch-${slot.key}`
            const saving = busyKey === `official-save-${slot.key}`
            const importing = busyKey === `official-import-${slot.key}`
            const canSave = data.encryptionReady && Boolean(draft.apiKey.trim() || existing)
            const canFetch = Boolean(draft.apiKey.trim() || existing)

            return (
              <div key={slot.key} className="space-y-3 rounded-2xl border p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{slot.name}</span>
                    {existing && (
                      <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        {existing.enabled ? 'Configured' : 'Disabled'}
                      </span>
                    )}
                  </div>
                  <a
                    href={slot.consoleUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Get ${slot.name} API key`}
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <span>API keys</span>
                    <ExternalLinkIcon className="size-3" />
                  </a>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor={`official-key-${slot.key}`}>API Key</Label>
                  <Input
                    id={`official-key-${slot.key}`}
                    type="password"
                    autoComplete="new-password"
                    placeholder={existing ? existing.apiKeyMask : slot.keyPlaceholder}
                    value={draft.apiKey}
                    onChange={event =>
                      updateOfficialDraft(slot.key, current => ({ ...current, apiKey: event.target.value }))
                    }
                  />
                </div>

                {existing && (
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={event =>
                        updateOfficialDraft(slot.key, current => ({
                          ...current,
                          enabledOverride: event.target.checked,
                        }))
                      }
                      className="size-3.5 accent-primary"
                    />
                    <span>Enabled</span>
                  </label>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={fetching || saving || !canFetch}
                    onClick={() => void handleFetchOfficial(slot)}
                  >
                    {fetching ? <Loader2Icon className="size-3.5 animate-spin" /> : <PlugZapIcon className="size-3.5" />}
                    Fetch
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={saving || fetching || !canSave}
                    onClick={() => void handleSaveOfficial(slot)}
                  >
                    {saving ? <Loader2Icon className="size-3.5 animate-spin" /> : <SaveIcon className="size-3.5" />}
                    Save
                  </Button>
                  {existing && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${slot.name}`}
                      disabled={busyKey === `delete-provider-${existing.id}`}
                      onClick={() => void handleDeleteProvider(existing)}
                    >
                      <Trash2Icon className="size-3.5" />
                    </Button>
                  )}
                </div>

                <DiscoveredModelList
                  models={draft.discoveredModels}
                  selected={draft.selectedModels}
                  importing={importing}
                  disabledImport={!existing && !draft.apiKey.trim()}
                  onToggle={modelId =>
                    updateOfficialDraft(slot.key, current => {
                      const next = new Set(current.selectedModels)
                      if (next.has(modelId)) next.delete(modelId)
                      else next.add(modelId)
                      return { ...current, selectedModels: next }
                    })
                  }
                  onImport={() => void handleImportOfficial(slot)}
                />
              </div>
            )
          })}
        </div>
      </section>

      {/* 任意多个第三方供应商 */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-medium">Third-party providers</h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setCustomDraft(emptyCustomDraft())
              setCustomDiscovered([])
              setCustomSelected(new Set())
              setShowCustomForm(true)
            }}
          >
            <PlusIcon />
            Add provider
          </Button>
        </div>

        {thirdPartyProviders.length > 0 && (
          <ul className="divide-y rounded-2xl border">
            {thirdPartyProviders.map(provider => (
              <li key={provider.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{provider.name}</span>
                    <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                      {PROTOCOL_LABELS[provider.protocol]}
                    </code>
                    {!provider.enabled && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                        Disabled
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {provider.baseUrl || 'Default endpoint'} · {provider.apiKeyMask}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => startEditCustomProvider(provider)}
                  >
                    <PencilIcon className="size-3.5" />
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busyKey === `delete-provider-${provider.id}`}
                    onClick={() => void handleDeleteProvider(provider)}
                  >
                    <Trash2Icon className="size-3.5" />
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {showCustomForm && (
          <div className="space-y-4 rounded-2xl border p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-medium">
                {customDraft.id ? `Edit ${customDraft.name}` : 'Add third-party provider'}
              </h3>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowCustomForm(false)}
              >
                Close
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="provider-name">Provider name</Label>
                <Input
                  id="provider-name"
                  placeholder="Custom provider"
                  value={customDraft.name}
                  onChange={event => setCustomDraft(current => ({ ...current, name: event.target.value }))}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="provider-protocol">Protocol</Label>
                <select
                  id="provider-protocol"
                  value={customDraft.protocol}
                  onChange={event =>
                    setCustomDraft(current => ({
                      ...current,
                      protocol: event.target.value as AgentProtocol,
                    }))
                  }
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {AGENT_PROTOCOLS.map(protocol => (
                    <option key={protocol} value={protocol}>
                      {PROTOCOL_LABELS[protocol]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="provider-base-url">Base URL</Label>
                <Input
                  id="provider-base-url"
                  placeholder={PROTOCOL_URL_PLACEHOLDERS[customDraft.protocol]}
                  value={customDraft.baseUrl}
                  onChange={event => setCustomDraft(current => ({ ...current, baseUrl: event.target.value }))}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="provider-api-key">API Key</Label>
                <Input
                  id="provider-api-key"
                  type="password"
                  autoComplete="new-password"
                  placeholder={
                    customDraft.hasExistingKey
                      ? customDraft.apiKeyMask
                      : PROTOCOL_KEY_PLACEHOLDERS[customDraft.protocol]
                  }
                  value={customDraft.apiKey}
                  onChange={event => setCustomDraft(current => ({ ...current, apiKey: event.target.value }))}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-6 text-sm">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={customDraft.enabled}
                  onChange={event => setCustomDraft(current => ({ ...current, enabled: event.target.checked }))}
                  className="size-4 accent-primary"
                />
                <span>Enabled</span>
              </label>

              {customDraft.protocol === 'openai-responses' && (
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={customDraft.statelessStore}
                    onChange={event =>
                      setCustomDraft(current => ({ ...current, statelessStore: event.target.checked }))
                    }
                    className="size-4 accent-primary"
                  />
                  <span>Stateless responses</span>
                </label>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
              <Button
                type="button"
                variant="outline"
                disabled={busyKey === 'custom-fetch' || busyKey === 'custom-save'}
                onClick={() => void handleFetchCustom()}
              >
                {busyKey === 'custom-fetch' ? (
                  <Loader2Icon className="size-4 animate-spin" />
                ) : (
                  <PlugZapIcon className="size-4" />
                )}
                Fetch models
              </Button>
              <Button
                type="button"
                disabled={
                  busyKey === 'custom-save' ||
                  busyKey === 'custom-fetch' ||
                  !data.encryptionReady ||
                  !customDraft.name.trim() ||
                  (!customDraft.hasExistingKey && !customDraft.apiKey.trim())
                }
                onClick={() => void handleSaveCustom()}
              >
                {busyKey === 'custom-save' ? (
                  <Loader2Icon className="size-4 animate-spin" />
                ) : (
                  <SaveIcon className="size-4" />
                )}
                Save provider
              </Button>
            </div>

            <DiscoveredModelList
              models={customDiscovered}
              selected={customSelected}
              importing={busyKey === 'custom-import'}
              disabledImport={!customDraft.id && (!customDraft.name.trim() || !customDraft.apiKey.trim())}
              onToggle={modelId =>
                setCustomSelected(current => {
                  const next = new Set(current)
                  if (next.has(modelId)) next.delete(modelId)
                  else next.add(modelId)
                  return next
                })
              }
              onImport={() => void handleImportCustom()}
            />
          </div>
        )}
      </section>

      {/* 模型列表 */}
      <section className="space-y-4">
        <h2 className="font-medium">Models</h2>

        {data.providers.length > 0 && (
          <div className="grid grid-cols-1 gap-3 rounded-2xl border p-4 md:grid-cols-12 md:items-end">
            <div className="space-y-1.5 md:col-span-3">
              <Label htmlFor="manual-model-provider">Provider</Label>
              <select
                id="manual-model-provider"
                value={manualProviderId}
                onChange={event => setManualProviderId(event.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {data.providers.map(provider => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5 md:col-span-4">
              <Label htmlFor="manual-model-id">Model ID</Label>
              <Input
                id="manual-model-id"
                placeholder="gpt-4.1-mini"
                value={manualModelId}
                onChange={event => setManualModelId(event.target.value)}
              />
            </div>
            <div className="space-y-1.5 md:col-span-3">
              <Label htmlFor="manual-model-label">Display label</Label>
              <Input
                id="manual-model-label"
                placeholder="Optional"
                value={manualLabel}
                onChange={event => setManualLabel(event.target.value)}
              />
            </div>
            <div className="flex items-center justify-between gap-2 md:col-span-2">
              {manualProvider?.protocol === 'openai-responses' && (
                <label className="flex cursor-pointer items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={manualReasoning}
                    onChange={event => setManualReasoning(event.target.checked)}
                    className="size-3.5 accent-primary"
                  />
                  <span>Reasoning</span>
                </label>
              )}
              <Button
                type="button"
                size="sm"
                className="ml-auto"
                disabled={busyKey === 'model-add' || !manualProviderId || !manualModelId.trim()}
                onClick={() => void handleAddManualModel()}
              >
                <PlusIcon className="size-3.5" />
                Add
              </Button>
            </div>
          </div>
        )}

        {data.models.length > 0 ? (
          <ul className="divide-y rounded-2xl border">
            {data.models.map(model => (
              <li key={model.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-sm">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{model.label}</span>
                    {model.label !== model.modelId && (
                      <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                        {model.modelId}
                      </code>
                    )}
                    {model.isDefault && (
                      <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground">
                        Default
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{model.providerName}</p>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  {model.protocol === 'openai-responses' && (
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={model.isReasoning}
                        disabled={busyKey === model.id}
                        onChange={() => void toggleModelFlag(model, 'isReasoning')}
                        className="size-3.5 accent-primary"
                      />
                      <span>Reasoning</span>
                    </label>
                  )}
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={model.enabled}
                      disabled={busyKey === model.id}
                      onChange={() => void toggleModelFlag(model, 'enabled')}
                      className="size-3.5 accent-primary"
                    />
                    <span>Enabled</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={model.publicEnabled}
                      disabled={busyKey === model.id}
                      onChange={() => void toggleModelFlag(model, 'publicEnabled')}
                      className="size-3.5 accent-primary"
                    />
                    <span>Public</span>
                  </label>
                  {!model.isDefault && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyKey === model.id}
                      onClick={() => void handleSetDefault(model)}
                    >
                      <StarIcon className="size-3.5" />
                      Set default
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busyKey === model.id}
                    onClick={() => void handleDeleteModel(model)}
                  >
                    <Trash2Icon className="size-3.5" />
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            No models configured yet.
          </p>
        )}
      </section>

      {/* 访客 AI 与配额策略 */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-medium">Visitor AI &amp; Quota</h2>
          <p className="text-xs text-muted-foreground">
            Control whether signed-in GitHub visitors can chat with read-only public models and configure daily PostgreSQL quotas.
          </p>
        </div>

        <div className="space-y-4 rounded-2xl border p-5">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={quotaDraft.publicChatEnabled}
              onChange={event =>
                setQuotaDraft(current => ({ ...current, publicChatEnabled: event.target.checked }))
              }
              className="size-4 accent-primary"
            />
            <span>Enable public read-only AI assistant for signed-in visitors</span>
          </label>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="quota-daily-requests">Daily requests / user</Label>
              <Input
                id="quota-daily-requests"
                type="number"
                min={1}
                max={1000}
                value={quotaDraft.dailyRequestLimit}
                onChange={event =>
                  setQuotaDraft(current => ({
                    ...current,
                    dailyRequestLimit: Math.max(1, Number(event.target.value) || 1),
                  }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quota-daily-tokens">Daily tokens / user</Label>
              <Input
                id="quota-daily-tokens"
                type="number"
                min={1000}
                max={5000000}
                step={1000}
                value={quotaDraft.dailyTokenLimit}
                onChange={event =>
                  setQuotaDraft(current => ({
                    ...current,
                    dailyTokenLimit: Math.max(1000, Number(event.target.value) || 1000),
                  }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quota-max-steps">Max tool steps / run</Label>
              <Input
                id="quota-max-steps"
                type="number"
                min={1}
                max={40}
                value={quotaDraft.maxStepsPerRun}
                onChange={event =>
                  setQuotaDraft(current => ({
                    ...current,
                    maxStepsPerRun: Math.max(1, Number(event.target.value) || 1),
                  }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quota-cooldown">Cooldown (seconds)</Label>
              <Input
                id="quota-cooldown"
                type="number"
                min={0}
                max={300}
                value={quotaDraft.cooldownSeconds}
                onChange={event =>
                  setQuotaDraft(current => ({
                    ...current,
                    cooldownSeconds: Math.max(0, Number(event.target.value) || 0),
                  }))
                }
              />
            </div>
          </div>

          <div className="flex items-center justify-end">
            <Button
              type="button"
              size="sm"
              disabled={busyKey === 'quota-save'}
              onClick={() => void handleSaveQuotaPolicy()}
            >
              <SaveIcon className="size-3.5" />
              Save quota policy
            </Button>
          </div>
        </div>
      </section>

      {/* 已登录用户权限控制 */}
      <section className="space-y-3">
        <h2 className="font-medium">Signed-in users</h2>
        {users.length > 0 ? (
          <ul className="divide-y rounded-2xl border">
            {users.map(item => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-sm">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{item.name}</span>
                    {item.isAdmin && (
                      <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground">
                        Admin
                      </span>
                    )}
                    {item.status === 'blocked' && (
                      <span className="rounded border border-destructive/40 bg-destructive/5 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                        Blocked
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {item.githubAccountId ? `GitHub #${item.githubAccountId}` : item.id}
                  </p>
                </div>

                {!item.isAdmin && (
                  <Button
                    type="button"
                    size="sm"
                    variant={item.status === 'blocked' ? 'outline' : 'ghost'}
                    disabled={busyKey === `user-${item.id}`}
                    onClick={() => void handleToggleUserBlock(item)}
                  >
                    {item.status === 'blocked' ? 'Unblock' : 'Block'}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            No signed-in users yet.
          </p>
        )}
      </section>

      {/* 运行记录 */}
      <section className="space-y-3">
        <h2 className="font-medium">Recent runs</h2>
        {data.recentRuns.length > 0 ? (
          <div className="overflow-x-auto rounded-2xl border">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-muted/30 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Model</th>
                  <th className="px-4 py-2.5 font-medium">Steps</th>
                  <th className="px-4 py-2.5 font-medium">Tokens (in / out)</th>
                  <th className="px-4 py-2.5 font-medium">Stopped by</th>
                  <th className="px-4 py-2.5 font-medium">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.recentRuns.map(run => (
                  <tr key={run.id}>
                    <td className="px-4 py-2.5 font-mono">{run.model}</td>
                    <td className="px-4 py-2.5">{run.stepCount}</td>
                    <td className="px-4 py-2.5">
                      {run.inputTokens} / {run.outputTokens}
                    </td>
                    <td className="px-4 py-2.5">{run.stoppedBy}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {new Date(run.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="rounded-xl border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            No runs yet.
          </p>
        )}
      </section>
    </div>
  )
}
