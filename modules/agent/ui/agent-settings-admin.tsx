'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  DownloadIcon,
  ExternalLinkIcon,
  KeyRoundIcon,
  Loader2Icon,
  PencilIcon,
  PlugZapIcon,
  PlusIcon,
  RotateCcwIcon,
  SaveIcon,
  ShieldBanIcon,
  ShieldCheckIcon,
  StarIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react'
import { AiModelBrandIcon, GitHubBrandIcon } from '@/components/icons/brand-icons'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useActionFeedback, type FeedbackNotice } from '@/hooks/useActionFeedback'
import { useBeforeUnload } from '@/hooks/useBeforeUnload'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import type { ManagedUserSummary } from '@/modules/auth/model'
import { setUserControlStatusAction } from '@/modules/auth/server/actions/users'
import {
  AGENT_PROTOCOLS,
  AGENT_WRITING_MEMORY_MAX_CHARS,
  type AgentModelConfig,
  type AgentProtocol,
  type AgentProviderPublic,
  type AgentQuotaPolicyInput,
  type AgentSettingsData,
} from '../model'
import {
  blockPublicIpAction,
  deleteAgentModelAction,
  deleteAgentProviderAction,
  importAgentModelsAction,
  reencryptStoredSecretsAction,
  resetTodayPublicUsageAction,
  saveAgentModelAction,
  saveAgentProviderAction,
  saveAgentQuotaPolicyAction,
  saveAgentWritingMemoryAction,
  setDefaultAgentModelAction,
  testAgentProviderAction,
  unblockPublicIpAction,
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

type FeedbackState = FeedbackNotice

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
  const { t } = useI18n()
  if (models.length === 0) return null

  return (
    <div className="space-y-3 rounded-xl border bg-muted/20 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-foreground">{t.agentSettings.discoveredModelsCount(models.length)}</span>
        <Button
          type="button"
          size="sm"
          disabled={importing || disabledImport || selected.size === 0}
          onClick={onImport}
        >
          {importing ? <Loader2Icon className="animate-spin" /> : <DownloadIcon />}
          {importing ? t.agentSettings.importingModels : t.agentSettings.importSelectedCount(selected.size)}
        </Button>
      </div>
      <div className="grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
        {models.map(modelId => {
          const checked = selected.has(modelId)
          return (
            <label
              key={modelId}
              className={
                checked
                  ? 'flex cursor-pointer select-none items-center gap-2 rounded-lg border border-foreground bg-accent/30 px-2.5 py-2 text-sm ring-1 ring-foreground transition-colors'
                  : 'flex cursor-pointer select-none items-center gap-2 rounded-lg border bg-background px-2.5 py-2 text-sm transition-colors hover:border-foreground/50'
              }
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onToggle(modelId)}
                className="size-4 accent-primary"
              />
              <span className="truncate font-mono text-xs sm:text-sm">{modelId}</span>
            </label>
          )
        })}
      </div>
    </div>
  )
}

const DEFAULT_QUOTA_FORM: AgentQuotaPolicyInput = {
  publicChatEnabled: false,
  dailyRequestLimit: 500,
  dailyTokenLimit: 500000,
  maxStepsPerRun: 8,
  cooldownSeconds: 0,
}

export function AgentSettingsAdmin({
  initial,
  initialUsers = [],
}: {
  initial: AgentSettingsData
  initialUsers?: ManagedUserSummary[]
}) {
  const router = useRouter()
  const { t, formatDateTime } = useI18n()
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
  const [pendingDeleteProvider, setPendingDeleteProvider] = useState<AgentProviderPublic | null>(null)
  const [pendingDeleteModel, setPendingDeleteModel] = useState<AgentModelConfig | null>(null)
  const [pendingBlockUser, setPendingBlockUser] = useState<ManagedUserSummary | null>(null)
  const [manualProviderId, setManualProviderId] = useState<string>(() => initial.providers[0]?.id ?? '')
  const [manualModelId, setManualModelId] = useState('')
  const [manualLabel, setManualLabel] = useState('')
  const [manualReasoning, setManualReasoning] = useState(false)
  const [blockIpInput, setBlockIpInput] = useState('')
  const [blockIpReason, setBlockIpReason] = useState('')
  const [writingMemoryDraft, setWritingMemoryDraft] = useState<string>(initial.writingMemory ?? '')
  const { feedback, notify, clear } = useActionFeedback()

  function setFeedback(next: FeedbackState | null) {
    if (next) {
      notify(next)
    } else {
      clear()
    }
  }

  useBeforeUnload(
    writingMemoryDraft !== (data.writingMemory ?? '') ||
      customDraft.name.trim().length > 0 ||
      customDraft.baseUrl.trim().length > 0 ||
      customDraft.apiKey.trim().length > 0,
  )

  function reportUnexpectedError() {
    setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
  }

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
    if (typeof next.writingMemory === 'string') {
      setWritingMemoryDraft(next.writingMemory)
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
    syncSettings(result.settings, t.agentSettings.savedNamedFeedback(slot.name))
    return result.provider
  }

  async function handleSaveOfficial(slot: (typeof OFFICIAL_SLOTS)[number]) {
    setBusyKey(`official-save-${slot.key}`)
    setFeedback(null)
    try {
      await saveOfficialProvider(slot)
    } catch {
      reportUnexpectedError()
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
    } catch {
      reportUnexpectedError()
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
    } catch {
      reportUnexpectedError()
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
    } catch {
      reportUnexpectedError()
    } finally {
      setBusyKey(null)
      setPendingDeleteProvider(null)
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
    syncSettings(result.settings, t.agentSettings.savedNamedFeedback(result.provider.name))
    return result.provider
  }

  async function handleSaveCustom() {
    setBusyKey('custom-save')
    setFeedback(null)
    try {
      await saveCustomProvider()
    } catch {
      reportUnexpectedError()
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
    } catch {
      reportUnexpectedError()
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
    } catch {
      reportUnexpectedError()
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
      syncSettings(result.settings, t.agentSettings.addedModelFeedback(result.model.modelId))
    } catch {
      reportUnexpectedError()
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
    } catch {
      reportUnexpectedError()
    } finally {
      setBusyKey(null)
    }
  }

  async function handleSaveWritingMemory() {
    setBusyKey('writing-memory-save')
    setFeedback(null)
    try {
      const result = await saveAgentWritingMemoryAction(writingMemoryDraft)
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      syncSettings(result.settings, result.message)
    } catch {
      reportUnexpectedError()
    } finally {
      setBusyKey(null)
    }
  }

  async function handleSaveQuotaPolicy() {
    setBusyKey('quota-save')
    setFeedback(null)
    try {
      const result = await saveAgentQuotaPolicyAction({
        ...quotaDraft,
        cooldownSeconds: 0,
      })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      syncSettings(result.settings, result.message)
    } catch {
      reportUnexpectedError()
    } finally {
      setBusyKey(null)
    }
  }

  async function handleResetTodayUsage(reenable: boolean) {
    setBusyKey(reenable ? 'usage-reenable' : 'usage-reset')
    setFeedback(null)
    try {
      const result = await resetTodayPublicUsageAction({ reenable })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      syncSettings(result.settings, result.message)
    } catch {
      reportUnexpectedError()
    } finally {
      setBusyKey(null)
    }
  }

  async function handleBlockIp(ip: string, reason = '') {
    const trimmed = ip.trim()
    if (!trimmed) return
    setBusyKey(`ip-block-${trimmed}`)
    setFeedback(null)
    try {
      const result = await blockPublicIpAction({ ip: trimmed, reason })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      setBlockIpInput('')
      setBlockIpReason('')
      syncSettings(result.settings, result.message)
    } catch {
      reportUnexpectedError()
    } finally {
      setBusyKey(null)
    }
  }

  async function handleUnblockIp(ip: string) {
    setBusyKey(`ip-unblock-${ip}`)
    setFeedback(null)
    try {
      const result = await unblockPublicIpAction(ip)
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      syncSettings(result.settings, result.message)
    } catch {
      reportUnexpectedError()
    } finally {
      setBusyKey(null)
    }
  }

  async function handleReencryptSecrets() {
    setBusyKey('reencrypt-secrets')
    setFeedback(null)
    try {
      const result = await reencryptStoredSecretsAction()
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
        return
      }
      syncSettings(result.settings, result.message)
    } catch {
      reportUnexpectedError()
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
        message:
          nextStatus === 'blocked'
            ? t.agentSettings.blockedUserFeedback(target.name)
            : t.agentSettings.unblockedUserFeedback(target.name),
      })
      router.refresh()
    } catch {
      reportUnexpectedError()
    } finally {
      setBusyKey(null)
      setPendingBlockUser(null)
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
    } catch {
      reportUnexpectedError()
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
    } catch {
      reportUnexpectedError()
    } finally {
      setBusyKey(null)
      setPendingDeleteModel(null)
    }
  }

  const manualProvider = data.providers.find(provider => provider.id === manualProviderId)
  const enabledProviderIds = useMemo(
    () => new Set(data.providers.filter(provider => provider.enabled).map(provider => provider.id)),
    [data.providers],
  )
  const enabledPublicModelCount = useMemo(
    () => data.models.filter(model => model.enabled && model.publicEnabled && enabledProviderIds.has(model.providerId)).length,
    [data.models, enabledProviderIds],
  )
  const isCircuitTripped = Boolean(data.quotaPolicy?.trippedAt && !data.quotaPolicy.publicChatEnabled)
  const todayUsage = data.todayGlobalUsage ?? { usageDate: '', requestCount: 0, tokenCount: 0 }
  const topPublicIps = data.topPublicIps ?? []
  const blockedIps = data.blockedIps ?? []

  return (
    <div className="space-y-8">
      {!data.encryptionReady && (
        <Alert variant="destructive">
          <AlertDescription>{t.agentSettings.encryptionMissing}</AlertDescription>
        </Alert>
      )}

      {feedback && (
        <Alert
          role={feedback.status === 'error' ? 'alert' : 'status'}
          variant={feedback.status === 'error' ? 'destructive' : 'default'}
          className="flex flex-wrap items-center justify-between gap-4"
        >
          <span className="inline-flex items-center gap-2">
            {feedback.status === 'success' && <CheckCircle2Icon className="size-4 shrink-0" />}
            {feedback.message}
          </span>
          {feedback.signInRequired && (
            <Button asChild size="sm" variant="outline">
              <Link href={routes.admin.login}>
                <GitHubBrandIcon aria-hidden="true" />
                {t.common.signInWithGithub}
              </Link>
            </Button>
          )}
        </Alert>
      )}

      {/* 三个官方入口 */}
      <section className="space-y-4">
        <h2 className="font-medium">{t.agentSettings.officialProviders}</h2>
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
                    <AiModelBrandIcon label={slot.name} protocol={slot.protocol} className="size-4 shrink-0" />
                    <span className="font-medium">{slot.name}</span>
                    {existing && (
                      <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        {existing.enabled ? t.agentSettings.configuredBadge : t.agentSettings.disabledBadge}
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
                    <span>{t.agentSettings.apiKeysLink}</span>
                    <ExternalLinkIcon className="size-3.5" />
                  </a>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor={`official-key-${slot.key}`}>{t.agentSettings.apiKeyLabel}</Label>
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
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={event =>
                        updateOfficialDraft(slot.key, current => ({
                          ...current,
                          enabledOverride: event.target.checked,
                        }))
                      }
                      className="size-4 accent-primary"
                    />
                    <span>{t.agentSettings.enabledLabel}</span>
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
                    {fetching ? <Loader2Icon className="animate-spin" /> : <PlugZapIcon />}
                    {t.agentSettings.fetchModels}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={saving || fetching || !canSave}
                    onClick={() => void handleSaveOfficial(slot)}
                  >
                    {saving ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
                    {t.agentSettings.saveProviderBtn}
                  </Button>
                  {existing && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${slot.name}`}
                      disabled={busyKey === `delete-provider-${existing.id}`}
                      onClick={() => setPendingDeleteProvider(existing)}
                    >
                      <Trash2Icon />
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
          <h2 className="font-medium">{t.agentSettings.thirdPartyProviders}</h2>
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
            {t.agentSettings.addProvider}
          </Button>
        </div>

        {thirdPartyProviders.length > 0 && (
          <ul className="divide-y rounded-2xl border">
            {thirdPartyProviders.map(provider => (
              <li key={provider.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <AiModelBrandIcon
                      label={provider.name}
                      protocol={provider.protocol}
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                    <span className="font-medium">{provider.name}</span>
                    <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                      {PROTOCOL_LABELS[provider.protocol]}
                    </code>
                    {!provider.enabled && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                        {t.agentSettings.disabledBadge}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-sm text-muted-foreground">
                    {provider.baseUrl || t.agentSettings.defaultEndpoint} · {provider.apiKeyMask}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => startEditCustomProvider(provider)}
                  >
                    <PencilIcon aria-hidden="true" />
                    {t.common.edit}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busyKey === `delete-provider-${provider.id}`}
                    onClick={() => setPendingDeleteProvider(provider)}
                  >
                    <Trash2Icon aria-hidden="true" />
                    {t.agentSettings.removeBtn}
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
                {customDraft.id
                  ? t.agentSettings.editProviderTitle(customDraft.name)
                  : t.agentSettings.addThirdPartyProvider}
              </h3>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowCustomForm(false)}
              >
                <XIcon />
                {t.agentSettings.close}
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="provider-name">{t.agentSettings.providerName}</Label>
                <Input
                  id="provider-name"
                  placeholder={t.agentSettings.providerName}
                  value={customDraft.name}
                  onChange={event => setCustomDraft(current => ({ ...current, name: event.target.value }))}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="provider-protocol">{t.agentSettings.protocol}</Label>
                <select
                  id="provider-protocol"
                  value={customDraft.protocol}
                  onChange={event =>
                    setCustomDraft(current => ({
                      ...current,
                      protocol: event.target.value as AgentProtocol,
                    }))
                  }
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30 [&_option]:bg-popover [&_option]:text-popover-foreground"
                >
                  {AGENT_PROTOCOLS.map(protocol => (
                    <option key={protocol} value={protocol}>
                      {PROTOCOL_LABELS[protocol]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="provider-base-url">{t.agentSettings.baseUrl}</Label>
                <Input
                  id="provider-base-url"
                  placeholder={PROTOCOL_URL_PLACEHOLDERS[customDraft.protocol]}
                  value={customDraft.baseUrl}
                  onChange={event => setCustomDraft(current => ({ ...current, baseUrl: event.target.value }))}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="provider-api-key">{t.agentSettings.apiKeyLabel}</Label>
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
              <div className="flex items-center gap-2">
                <Checkbox
                  id="custom-provider-enabled"
                  checked={customDraft.enabled}
                  onCheckedChange={checked =>
                    setCustomDraft(current => ({ ...current, enabled: checked === true }))
                  }
                />
                <Label htmlFor="custom-provider-enabled" className="cursor-pointer font-normal">
                  {t.agentSettings.enabledLabel}
                </Label>
              </div>

              {customDraft.protocol === 'openai-responses' && (
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="custom-provider-stateless"
                    checked={customDraft.statelessStore}
                    onCheckedChange={checked =>
                      setCustomDraft(current => ({ ...current, statelessStore: checked === true }))
                    }
                  />
                  <Label htmlFor="custom-provider-stateless" className="cursor-pointer font-normal">
                    {t.agentSettings.statelessStoreLabel}
                  </Label>
                </div>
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
                {t.agentSettings.testConnection}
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
                {t.agentSettings.saveProviderFull}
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
        <h2 className="font-medium">{t.agentSettings.models}</h2>

        {data.providers.length > 0 && (
          <div className="grid grid-cols-1 gap-3 rounded-2xl border p-4 md:grid-cols-12 md:items-end">
            <div className="space-y-1.5 md:col-span-3">
              <Label htmlFor="manual-model-provider">{t.agentSettings.providerLabel}</Label>
              <select
                id="manual-model-provider"
                value={manualProviderId}
                onChange={event => setManualProviderId(event.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30 [&_option]:bg-popover [&_option]:text-popover-foreground"
              >
                {data.providers.map(provider => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5 md:col-span-4">
              <Label htmlFor="manual-model-id">{t.agentSettings.modelIdLabel}</Label>
              <Input
                id="manual-model-id"
                placeholder="gpt-4.1-mini"
                value={manualModelId}
                onChange={event => setManualModelId(event.target.value)}
              />
            </div>
            <div className="space-y-1.5 md:col-span-3">
              <Label htmlFor="manual-model-label">{t.agentSettings.displayLabel}</Label>
              <Input
                id="manual-model-label"
                placeholder={t.agentSettings.optionalPlaceholder}
                value={manualLabel}
                onChange={event => setManualLabel(event.target.value)}
              />
            </div>
            <div className="flex items-center justify-between gap-2 md:col-span-2">
              {manualProvider?.protocol === 'openai-responses' && (
                <label className="flex cursor-pointer items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    checked={manualReasoning}
                    onChange={event => setManualReasoning(event.target.checked)}
                    className="size-4 accent-primary"
                  />
                  <span>{t.agentSettings.reasoningLabel}</span>
                </label>
              )}
              <Button
                type="button"
                size="sm"
                className="ml-auto"
                disabled={busyKey === 'model-add' || !manualProviderId || !manualModelId.trim()}
                onClick={() => void handleAddManualModel()}
              >
                <PlusIcon aria-hidden="true" />
                {t.agentSettings.addBtn}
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
                    <AiModelBrandIcon
                      label={`${model.providerName} ${model.modelId} ${model.label}`}
                      protocol={model.protocol}
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                    <span className="font-medium">{model.label}</span>
                    {model.label !== model.modelId && (
                      <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                        {model.modelId}
                      </code>
                    )}
                    {model.isDefault && (
                      <span className="rounded bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                        {t.agentSettings.defaultBadge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{model.providerName}</p>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-sm">
                  {model.protocol === 'openai-responses' && (
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={model.isReasoning}
                        disabled={busyKey === model.id}
                        onChange={() => void toggleModelFlag(model, 'isReasoning')}
                        className="size-4 accent-primary"
                      />
                      <span>{t.agentSettings.reasoningLabel}</span>
                    </label>
                  )}
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={model.enabled}
                      disabled={busyKey === model.id}
                      onChange={() => void toggleModelFlag(model, 'enabled')}
                      className="size-4 accent-primary"
                    />
                    <span>{t.agentSettings.enabledLabel}</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={model.publicEnabled}
                      disabled={busyKey === model.id}
                      onChange={() => void toggleModelFlag(model, 'publicEnabled')}
                      className="size-4 accent-primary"
                    />
                    <span>{t.agentSettings.publicAccessLabel}</span>
                  </label>
                  {!model.isDefault && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyKey === model.id}
                      onClick={() => void handleSetDefault(model)}
                    >
                      <StarIcon aria-hidden="true" />
                      {t.agentSettings.setDefault}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busyKey === model.id}
                    onClick={() => setPendingDeleteModel(model)}
                  >
                    <Trash2Icon aria-hidden="true" />
                    {t.agentSettings.removeBtn}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            {t.agentSettings.noModelsYet}
          </p>
        )}
      </section>

      {/* 作者写作规范 / 长期记忆（仅管理员后台私有注入） */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-medium">{t.agentSettings.writingMemoryHeading}</h2>
          <p className="text-sm text-muted-foreground">{t.agentSettings.writingMemoryDesc}</p>
        </div>
        <div className="space-y-3 rounded-2xl border p-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="agent-writing-memory">{t.agentSettings.writingMemoryHeading}</Label>
              <span className="text-xs text-muted-foreground">
                {t.agentSettings.writingMemoryCount(
                  writingMemoryDraft.length,
                  AGENT_WRITING_MEMORY_MAX_CHARS,
                )}
              </span>
            </div>
            <Textarea
              id="agent-writing-memory"
              rows={6}
              maxLength={AGENT_WRITING_MEMORY_MAX_CHARS}
              value={writingMemoryDraft}
              onChange={event => setWritingMemoryDraft(event.target.value)}
              placeholder={t.agentSettings.writingMemoryPlaceholder}
              className="min-h-32 resize-y font-mono text-xs leading-relaxed sm:text-sm"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">{t.agentSettings.writingMemoryPrivateNote}</p>
            <Button
              type="button"
              size="sm"
              disabled={
                busyKey === 'writing-memory-save' ||
                writingMemoryDraft.length > AGENT_WRITING_MEMORY_MAX_CHARS
              }
              onClick={() => void handleSaveWritingMemory()}
            >
              {busyKey === 'writing-memory-save' ? (
                <Loader2Icon className="animate-spin" aria-hidden="true" />
              ) : (
                <SaveIcon aria-hidden="true" />
              )}
              {busyKey === 'writing-memory-save'
                ? t.agentSettings.writingMemorySavingBtn
                : t.agentSettings.writingMemorySaveBtn}
            </Button>
          </div>
        </div>
      </section>

      {/* 公开 AI 与断路器策略 */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-medium">{t.agentSettings.visitorQuotaTitle}</h2>
          <p className="text-sm text-muted-foreground">
            {t.agentSettings.visitorQuotaDesc}
          </p>
        </div>

        {isCircuitTripped && data.quotaPolicy?.trippedAt && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive"
          >
            <div className="space-y-1">
              <p className="flex items-center gap-2 font-medium">
                <AlertTriangleIcon className="size-4 shrink-0" />
                <span>{t.agentSettings.circuitTrippedTitle}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                {t.agentSettings.circuitTrippedDesc(
                  data.quotaPolicy.trippedReason || 'budget exceeded',
                  formatDateTime(data.quotaPolicy.trippedAt),
                )}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={busyKey === 'usage-reenable' || enabledPublicModelCount === 0}
              onClick={() => void handleResetTodayUsage(true)}
            >
              <RotateCcwIcon aria-hidden="true" />
              {t.agentSettings.resetAndReenableBtn}
            </Button>
          </div>
        )}

        <div className="space-y-4 rounded-2xl border p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 px-4 py-3 text-sm">
            <div className="space-y-0.5">
              <p className="font-medium text-foreground">{t.agentSettings.todayGlobalUsageTitle}</p>
              <p className="text-xs text-muted-foreground">
                {t.agentSettings.todayGlobalUsageSummary(
                  todayUsage.requestCount,
                  quotaDraft.dailyRequestLimit,
                  todayUsage.tokenCount.toLocaleString(),
                  quotaDraft.dailyTokenLimit.toLocaleString(),
                )}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busyKey === 'usage-reset'}
              onClick={() => void handleResetTodayUsage(false)}
            >
              <RotateCcwIcon aria-hidden="true" />
              {t.agentSettings.resetUsageBtn}
            </Button>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={quotaDraft.publicChatEnabled}
              disabled={!quotaDraft.publicChatEnabled && enabledPublicModelCount === 0}
              onChange={event =>
                setQuotaDraft(current => ({ ...current, publicChatEnabled: event.target.checked }))
              }
              className="size-4 accent-primary"
            />
            <span>{t.agentSettings.visitorQuotaEnable}</span>
          </label>

          {enabledPublicModelCount === 0 && (
            <p className="text-xs text-muted-foreground">
              {t.agentSettings.noPublicModelsHint}
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="quota-daily-requests">{t.agentSettings.dailyRequests}</Label>
              <Input
                id="quota-daily-requests"
                type="number"
                min={1}
                max={100000}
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
              <Label htmlFor="quota-daily-tokens">{t.agentSettings.dailyTokens}</Label>
              <Input
                id="quota-daily-tokens"
                type="number"
                min={1000}
                max={50000000}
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
              <Label htmlFor="quota-max-steps">{t.agentSettings.maxSteps}</Label>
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
          </div>

          <div className="flex items-center justify-end">
            <Button
              type="button"
              size="sm"
              disabled={busyKey === 'quota-save'}
              onClick={() => void handleSaveQuotaPolicy()}
            >
              <SaveIcon aria-hidden="true" />
              {t.agentSettings.saveQuotaPolicy}
            </Button>
          </div>
        </div>

        {/* 今日高频来源 IP（事后审计） */}
        <div className="space-y-3">
          <h3 className="text-sm font-medium">{t.agentSettings.topIpsHeading}</h3>
          {topPublicIps.length > 0 ? (
            <div className="overflow-x-auto rounded-2xl border">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-muted/30 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">{t.agentSettings.ipColumn}</th>
                    <th className="px-4 py-2.5 font-medium">{t.agentSettings.requestsColumn}</th>
                    <th className="px-4 py-2.5 font-medium">{t.agentSettings.tokensColumn}</th>
                    <th className="px-4 py-2.5 font-medium">{t.agentSettings.lastSeenColumn}</th>
                    <th className="px-4 py-2.5 text-right font-medium" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {topPublicIps.map(item => (
                    <tr key={item.clientIp}>
                      <td className="px-4 py-2.5 font-mono text-xs sm:text-sm">{item.clientIp}</td>
                      <td className="px-4 py-2.5">{item.requestCount}</td>
                      <td className="px-4 py-2.5">{item.tokenCount.toLocaleString()}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {formatDateTime(item.lastSeenAt)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {item.blocked ? (
                          <span className="rounded border border-destructive/40 bg-destructive/5 px-2 py-0.5 text-xs font-medium text-destructive">
                            {t.agentSettings.ipBlockedBadge}
                          </span>
                        ) : item.clientIp !== 'unknown' ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busyKey === `ip-block-${item.clientIp}`}
                            onClick={() => void handleBlockIp(item.clientIp, 'High public AI usage')}
                          >
                            <ShieldBanIcon aria-hidden="true" />
                            {t.agentSettings.blockIpBtn}
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-xl border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
              {t.agentSettings.noTopIpsYet}
            </p>
          )}
        </div>

        {/* 公开 AI IP 黑名单 */}
        <div className="space-y-3">
          <h3 className="text-sm font-medium">{t.agentSettings.ipBlacklistHeading}</h3>
          <div className="grid grid-cols-1 gap-3 rounded-2xl border p-4 md:grid-cols-12 md:items-end">
            <div className="space-y-1.5 md:col-span-5">
              <Label htmlFor="block-ip-input">{t.agentSettings.ipColumn}</Label>
              <Input
                id="block-ip-input"
                placeholder={t.agentSettings.ipBlacklistPlaceholder}
                value={blockIpInput}
                onChange={event => setBlockIpInput(event.target.value)}
              />
            </div>
            <div className="space-y-1.5 md:col-span-5">
              <Label htmlFor="block-ip-reason">{t.agentSettings.ipBlacklistReasonPlaceholder}</Label>
              <Input
                id="block-ip-reason"
                placeholder={t.agentSettings.ipBlacklistReasonPlaceholder}
                value={blockIpReason}
                onChange={event => setBlockIpReason(event.target.value)}
              />
            </div>
            <div className="md:col-span-2 md:text-right">
              <Button
                type="button"
                size="sm"
                disabled={!blockIpInput.trim() || busyKey === `ip-block-${blockIpInput.trim()}`}
                onClick={() => void handleBlockIp(blockIpInput, blockIpReason)}
              >
                <ShieldBanIcon aria-hidden="true" />
                {t.agentSettings.blockIpBtn}
              </Button>
            </div>
          </div>

          {blockedIps.length > 0 ? (
            <ul className="divide-y rounded-2xl border">
              {blockedIps.map(item => (
                <li key={item.ip} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div className="space-y-0.5">
                    <p className="font-mono text-xs font-medium sm:text-sm">{item.ip}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.reason ? `${item.reason} · ` : ''}
                      {formatDateTime(item.createdAt)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busyKey === `ip-unblock-${item.ip}`}
                    onClick={() => void handleUnblockIp(item.ip)}
                  >
                    <ShieldCheckIcon aria-hidden="true" />
                    {t.agentSettings.unblockIpBtn}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
              {t.agentSettings.noBlockedIps}
            </p>
          )}
        </div>
      </section>

      {/* 已登录用户权限控制 */}
      <section className="space-y-3">
        <h2 className="font-medium">{t.agentSettings.signedInUsers}</h2>
        {users.length > 0 ? (
          <ul className="divide-y rounded-2xl border">
            {users.map(item => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-sm">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{item.name}</span>
                    {item.isAdmin && (
                      <span className="rounded bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                        {t.agentSettings.adminBadge}
                      </span>
                    )}
                    {item.status === 'blocked' && (
                      <span className="rounded border border-destructive/40 bg-destructive/5 px-2 py-0.5 text-xs font-medium text-destructive">
                        {t.agentSettings.blockedBadge}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-sm text-muted-foreground">
                    {item.githubAccountId ? `GitHub #${item.githubAccountId}` : item.id}
                  </p>
                </div>

                {!item.isAdmin && (
                  <Button
                    type="button"
                    size="sm"
                    variant={item.status === 'blocked' ? 'outline' : 'ghost'}
                    disabled={busyKey === `user-${item.id}`}
                    onClick={() =>
                      item.status === 'blocked'
                        ? void handleToggleUserBlock(item)
                        : setPendingBlockUser(item)
                    }
                  >
                    {item.status === 'blocked' ? <ShieldCheckIcon /> : <ShieldBanIcon />}
                    {item.status === 'blocked' ? t.agentSettings.unblockUserBtn : t.agentSettings.blockUserBtn}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            {t.agentSettings.noSignedInUsers}
          </p>
        )}
      </section>

      {/* 加密凭据与 AUTH_SECRET 密钥轮换 */}
      {data.secretRotation && (
        <section className="space-y-3">
          <div className="space-y-1">
            <h2 className="font-medium">{t.agentSettings.keyRotationHeading}</h2>
            <p className="text-sm text-muted-foreground">{t.agentSettings.keyRotationDesc}</p>
          </div>
          <div className="space-y-3 rounded-2xl border p-5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground sm:text-sm">
                {t.agentSettings.keyRotationSummary(
                  data.secretRotation.primaryKeyId ?? '—',
                  data.secretRotation.currentSecrets,
                  data.secretRotation.totalSecrets,
                  data.secretRotation.legacySecrets,
                  data.secretRotation.fallbackKeyCount,
                )}
              </p>
              <Button
                type="button"
                size="sm"
                variant={data.secretRotation.legacySecrets > 0 ? 'default' : 'outline'}
                disabled={
                  !data.secretRotation.encryptionReady ||
                  data.secretRotation.totalSecrets === 0 ||
                  busyKey === 'reencrypt-secrets'
                }
                onClick={() => void handleReencryptSecrets()}
              >
                {busyKey === 'reencrypt-secrets' ? (
                  <Loader2Icon className="animate-spin" aria-hidden="true" />
                ) : (
                  <KeyRoundIcon aria-hidden="true" />
                )}
                {busyKey === 'reencrypt-secrets'
                  ? t.agentSettings.keyRotationRunningBtn
                  : t.agentSettings.keyRotationActionBtn}
              </Button>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t.agentSettings.keyRotationToolApprovalNote(data.secretRotation.hasDedicatedToolApprovalSecret)}
            </p>
          </div>
        </section>
      )}

      {/* 运行记录 */}
      <section className="space-y-3">
        <h2 className="font-medium">{t.agentSettings.recentRuns}</h2>
        {data.recentRuns.length > 0 ? (
          <div className="overflow-x-auto rounded-2xl border">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/30 text-xs text-muted-foreground">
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
                  <tr key={run.id}>
                    <td className="px-4 py-2.5 font-mono text-xs sm:text-sm">{run.model}</td>
                    <td className="px-4 py-2.5">{run.stepCount}</td>
                    <td className="px-4 py-2.5">
                      {run.inputTokens} / {run.outputTokens}
                    </td>
                    <td className="px-4 py-2.5">{run.stoppedBy}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {formatDateTime(run.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="rounded-xl border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            {t.agentSettings.noRunsYet}
          </p>
        )}
      </section>

      <AlertDialog
        open={pendingDeleteProvider !== null}
        onOpenChange={open => {
          if (!open) setPendingDeleteProvider(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingDeleteProvider ? t.agentSettings.deleteProviderTitle(pendingDeleteProvider.name) : ''}
            </AlertDialogTitle>
            <AlertDialogDescription>{t.agentSettings.deleteProviderDesc}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pendingDeleteProvider === null || busyKey !== null}
              onClick={() => {
                if (pendingDeleteProvider) {
                  void handleDeleteProvider(pendingDeleteProvider)
                }
              }}
            >
              {t.agentSettings.removeBtn}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={pendingDeleteModel !== null}
        onOpenChange={open => {
          if (!open) setPendingDeleteModel(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingDeleteModel ? t.agentSettings.deleteModelTitle(pendingDeleteModel.label) : ''}
            </AlertDialogTitle>
            <AlertDialogDescription>{t.agentSettings.deleteModelDesc}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pendingDeleteModel === null || busyKey !== null}
              onClick={() => {
                if (pendingDeleteModel) {
                  void handleDeleteModel(pendingDeleteModel)
                }
              }}
            >
              {t.agentSettings.removeBtn}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={pendingBlockUser !== null}
        onOpenChange={open => {
          if (!open) setPendingBlockUser(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingBlockUser ? t.agentSettings.blockUserTitle(pendingBlockUser.name) : ''}
            </AlertDialogTitle>
            <AlertDialogDescription>{t.agentSettings.blockUserDesc}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pendingBlockUser === null || busyKey !== null}
              onClick={() => {
                if (pendingBlockUser) {
                  void handleToggleUserBlock(pendingBlockUser)
                }
              }}
            >
              {t.agentSettings.blockUserBtn}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
