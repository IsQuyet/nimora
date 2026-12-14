'use client'

import { useState } from 'react'
import {
  CheckSquareIcon,
  ExternalLinkIcon,
  FlaskConicalIcon,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SaveIcon,
  Trash2Icon,
} from 'lucide-react'
import { AiModelBrandIcon } from '@/components/icons/brand-icons'
import { Alert, AlertDescription } from '@/components/ui/alert'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useActionFeedback, type FeedbackNotice } from '@/hooks/useActionFeedback'
import { useI18n } from '@/lib/i18n'
import { notifyAgentSettingsUpdated } from '@/lib/writing-context-bridge'
import {
  LLM_PROTOCOLS,
  type LlmModelConfig,
  type LlmProtocol,
  type LlmProviderPublic,
} from '../model'
import {
  deleteLlmModelAction,
  deleteLlmProviderAction,
  fetchLlmProviderModelsAction,
  importLlmModelsAction,
  saveLlmModelAction,
  saveLlmProviderAction,
  testLlmModelAction,
} from '../server/actions/providers'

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

const PROTOCOL_LABELS: Record<LlmProtocol, string> = {
  'openai-chat': 'OpenAI Chat Completions',
  'openai-responses': 'OpenAI Responses',
  anthropic: 'Anthropic Messages',
  google: 'Google Generative AI',
}

const PROTOCOL_KEY_PLACEHOLDERS: Record<LlmProtocol, string> = {
  'openai-chat': 'sk-...',
  'openai-responses': 'sk-...',
  anthropic: 'sk-ant-...',
  google: 'AIza...',
}

const PROTOCOL_URL_PLACEHOLDERS: Record<LlmProtocol, string> = {
  'openai-chat': 'https://.../v1',
  'openai-responses': 'https://.../v1',
  anthropic: 'https://.../v1',
  google: 'https://.../v1beta',
}

type OfficialDraft = {
  apiKey: string
  enabled: boolean
}

type CustomProviderDraft = {
  id?: string
  name: string
  protocol: LlmProtocol
  baseUrl: string
  apiKey: string
  enabled: boolean
}

type FetchDialogState = {
  providerId: string
  providerName: string
  models: string[]
  selected: string[]
  query: string
}

function buildOfficialDrafts(providers: LlmProviderPublic[]): Record<OfficialSlotKey, OfficialDraft> {
  const result = {} as Record<OfficialSlotKey, OfficialDraft>
  for (const slot of OFFICIAL_SLOTS) {
    const existing = providers.find(
      provider => provider.name.toLowerCase() === slot.name.toLowerCase() && !provider.baseUrl,
    )
    result[slot.key] = {
      apiKey: '',
      enabled: existing ? existing.enabled : true,
    }
  }
  return result
}

export function AdminLlmProviders({
  encryptionReady,
  initialProviders,
  initialModels,
}: {
  encryptionReady: boolean
  initialProviders: LlmProviderPublic[]
  initialModels: LlmModelConfig[]
}) {
  const { t } = useI18n()
  const { notify: reportFeedback } = useActionFeedback()
  const [providers, setProviders] = useState<LlmProviderPublic[]>(initialProviders)
  const [models, setModels] = useState<LlmModelConfig[]>(initialModels)
  const [officialDrafts, setOfficialDrafts] = useState<Record<OfficialSlotKey, OfficialDraft>>(() =>
    buildOfficialDrafts(initialProviders),
  )
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(() => new Set())
  const [customDialogDraft, setCustomDialogDraft] = useState<CustomProviderDraft | null>(null)
  const [fetchDialog, setFetchDialog] = useState<FetchDialogState | null>(null)
  const [manualModelDialog, setManualModelDialog] = useState<{
    providerId: string
    modelId: string
    label: string
  } | null>(null)
  const [pendingDeleteProvider, setPendingDeleteProvider] = useState<LlmProviderPublic | null>(null)
  const [pendingDeleteModel, setPendingDeleteModel] = useState<LlmModelConfig | null>(null)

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

  function applyProviderState(
    nextProviders: LlmProviderPublic[],
    nextModels: LlmModelConfig[],
    options?: { resetOfficialSlot?: OfficialSlotKey },
  ) {
    setProviders(nextProviders)
    setModels(nextModels)
    setOfficialDrafts(current => {
      const synced = buildOfficialDrafts(nextProviders)
      for (const slot of OFFICIAL_SLOTS) {
        if (slot.key !== options?.resetOfficialSlot) {
          synced[slot.key] = current[slot.key]
        }
      }
      return synced
    })
  }

  function findOfficialProvider(slot: (typeof OFFICIAL_SLOTS)[number]) {
    return providers.find(
      provider => provider.name.toLowerCase() === slot.name.toLowerCase() && !provider.baseUrl,
    )
  }

  const officialIds = new Set(
    OFFICIAL_SLOTS.map(slot => findOfficialProvider(slot)?.id).filter(
      (id): id is string => Boolean(id),
    ),
  )
  const customProviders = providers.filter(provider => !officialIds.has(provider.id))

  async function saveOfficialProvider(
    slot: (typeof OFFICIAL_SLOTS)[number],
  ): Promise<LlmProviderPublic | null> {
    const existing = findOfficialProvider(slot)
    const draft = officialDrafts[slot.key]
    const trimmedKey = draft.apiKey.trim()
    const result = await saveLlmProviderAction({
      id: existing?.id,
      name: slot.name,
      protocol: slot.protocol,
      baseUrl: '',
      apiKey: trimmedKey || undefined,
      enabled: draft.enabled,
    })
    if (result.status === 'error') {
      setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
      return null
    }
    applyProviderState(result.providers, result.models, { resetOfficialSlot: slot.key })
    return result.provider
  }

  async function handleSaveOfficial(slot: (typeof OFFICIAL_SLOTS)[number]) {
    setFeedback(null)
    await withBusyKey(`official-save-${slot.key}`, async () => {
      try {
        const saved = await saveOfficialProvider(slot)
        if (!saved) return
        setFeedback({ status: 'success', message: t.agentSettings.savedNamedFeedback(slot.name) })
        notifyAgentSettingsUpdated()
      } catch {
        setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
      }
    })
  }

  async function handleFetchOfficial(slot: (typeof OFFICIAL_SLOTS)[number]) {
    setFeedback(null)
    await withBusyKey(`official-fetch-${slot.key}`, async () => {
      try {
        let existing = findOfficialProvider(slot)
        if (!existing || officialDrafts[slot.key].apiKey.trim()) {
          const saved = await saveOfficialProvider(slot)
          if (!saved) return
          existing = saved
          notifyAgentSettingsUpdated()
        }
        const discovery = await fetchLlmProviderModelsAction({
          providerId: existing.id,
          protocol: slot.protocol,
          baseUrl: '',
        })
        if (!discovery.ok) {
          setFeedback({
            status: 'error',
            message: discovery.message,
            signInRequired: discovery.signInRequired,
          })
          return
        }
        setFetchDialog({
          providerId: existing.id,
          providerName: slot.name,
          models: discovery.models,
          selected: [],
          query: '',
        })
        setFeedback({ status: 'success', message: discovery.message })
      } catch {
        setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
      }
    })
  }

  function openNewCustomDialog() {
    setCustomDialogDraft({
      name: '',
      protocol: 'openai-chat',
      baseUrl: '',
      apiKey: '',
      enabled: true,
    })
  }

  function openEditCustomDialog(provider: LlmProviderPublic) {
    setCustomDialogDraft({
      id: provider.id,
      name: provider.name,
      protocol: provider.protocol,
      baseUrl: provider.baseUrl,
      apiKey: '',
      enabled: provider.enabled,
    })
  }

  async function saveCustomProvider(): Promise<LlmProviderPublic | null> {
    if (!customDialogDraft) return null
    const result = await saveLlmProviderAction({
      id: customDialogDraft.id,
      name: customDialogDraft.name,
      protocol: customDialogDraft.protocol,
      baseUrl: customDialogDraft.baseUrl,
      apiKey: customDialogDraft.apiKey.trim() || undefined,
      enabled: customDialogDraft.enabled,
    })
    if (result.status === 'error') {
      setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
      return null
    }
    applyProviderState(result.providers, result.models)
    return result.provider
  }

  async function handleSaveCustomProvider() {
    if (!customDialogDraft) return
    setFeedback(null)
    await withBusyKey('custom-save', async () => {
      try {
        const saved = await saveCustomProvider()
        if (!saved) return
        setCustomDialogDraft(null)
        setFeedback({ status: 'success', message: t.agentSettings.providerSaved })
        notifyAgentSettingsUpdated()
      } catch {
        setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
      }
    })
  }

  async function handleFetchCustomProvider() {
    if (!customDialogDraft) return
    setFeedback(null)
    await withBusyKey('custom-fetch', async () => {
      try {
        const saved = await saveCustomProvider()
        if (!saved) return
        notifyAgentSettingsUpdated()
        const discovery = await fetchLlmProviderModelsAction({
          providerId: saved.id,
          protocol: saved.protocol,
          baseUrl: saved.baseUrl,
        })
        if (!discovery.ok) {
          setFeedback({
            status: 'error',
            message: discovery.message,
            signInRequired: discovery.signInRequired,
          })
          return
        }
        setCustomDialogDraft(null)
        setFetchDialog({
          providerId: saved.id,
          providerName: saved.name,
          models: discovery.models,
          selected: [],
          query: '',
        })
        setFeedback({ status: 'success', message: discovery.message })
      } catch {
        setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
      }
    })
  }

  async function handleImportModels() {
    if (!fetchDialog || fetchDialog.selected.length === 0) return
    setFeedback(null)
    await withBusyKey('import-models', async () => {
      try {
        const result = await importLlmModelsAction({
          providerId: fetchDialog.providerId,
          modelIds: fetchDialog.selected,
        })
        if (result.status === 'error') {
          setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
          return
        }
        applyProviderState(result.providers, result.models)
        setFetchDialog(null)
        setFeedback({ status: 'success', message: result.message ?? t.agentSettings.modelsImported })
        notifyAgentSettingsUpdated()
      } catch {
        setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
      }
    })
  }

  async function handleDeleteProvider(provider: LlmProviderPublic) {
    setPendingDeleteProvider(null)
    setFeedback(null)
    await withBusyKey(`delete-provider-${provider.id}`, async () => {
      try {
        const result = await deleteLlmProviderAction(provider.id)
        if (result.status === 'error') {
          setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
          return
        }
        applyProviderState(result.providers, result.models)
        setFeedback({ status: 'success', message: result.message ?? t.agentSettings.providerDeleted })
        notifyAgentSettingsUpdated()
      } catch {
        setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
      }
    })
  }

  async function handleSaveManualModel() {
    if (!manualModelDialog || !manualModelDialog.providerId || !manualModelDialog.modelId.trim()) return
    const targetId = manualModelDialog.modelId.trim()
    setFeedback(null)
    await withBusyKey('add-manual-model', async () => {
      try {
        const result = await saveLlmModelAction({
          providerId: manualModelDialog.providerId,
          modelId: targetId,
          label: manualModelDialog.label.trim() || targetId,
          isDefault: models.length === 0,
          enabled: true,
          publicEnabled: false,
          sortOrder: models.length,
        })
        if (result.status === 'error') {
          setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
          return
        }
        applyProviderState(result.providers, result.models)
        setManualModelDialog(null)
        setFeedback({ status: 'success', message: t.agentSettings.addedModelFeedback(targetId) })
        notifyAgentSettingsUpdated()
      } catch {
        setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
      }
    })
  }

  async function handleTestModel(model: LlmModelConfig) {
    setFeedback(null)
    await withBusyKey(`test-model-${model.id}`, async () => {
      try {
        const result = await testLlmModelAction(model.id)
        setFeedback({
          status: result.ok ? 'success' : 'error',
          message: result.message,
          signInRequired: result.signInRequired,
        })
      } catch {
        setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
      }
    })
  }

  async function handleDeleteModel(model: LlmModelConfig) {
    setPendingDeleteModel(null)
    setFeedback(null)
    await withBusyKey(`delete-model-${model.id}`, async () => {
      try {
        const result = await deleteLlmModelAction(model.id)
        if (result.status === 'error') {
          setFeedback({ status: 'error', message: result.message, signInRequired: result.signInRequired })
          return
        }
        applyProviderState(result.providers, result.models)
        setFeedback({ status: 'success', message: result.message ?? t.agentSettings.modelRemoved })
        notifyAgentSettingsUpdated()
      } catch {
        setFeedback({ status: 'error', message: t.agentSettings.unexpectedActionError })
      }
    })
  }

  return (
    <section aria-labelledby="system-ai-providers-heading" className="space-y-6 border-t pt-8">
      <div className="space-y-1">
        <h2 id="system-ai-providers-heading" className="text-lg font-medium">
          {t.systemSecurity.aiProvidersHeading}
        </h2>
        <p className="text-sm text-muted-foreground">{t.systemSecurity.aiProvidersDesc}</p>
      </div>

      {!encryptionReady && (
        <Alert variant="destructive">
          <AlertDescription>{t.agentSettings.encryptionMissing}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-3">
        <h3 className="text-sm font-medium">{t.agentSettings.officialProviders}</h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {OFFICIAL_SLOTS.map(slot => {
            const existing = findOfficialProvider(slot)
            const draft = officialDrafts[slot.key]
            const fetchingSlot = busyKeys.has(`official-fetch-${slot.key}`)
            const savingSlot = busyKeys.has(`official-save-${slot.key}`)
            const slotBusy = fetchingSlot || savingSlot

            return (
              <Card key={slot.key} className="gap-4 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <AiModelBrandIcon
                        label={slot.name}
                        protocol={slot.protocol}
                        colored
                        className="size-4.5 shrink-0"
                      />
                      <span className="font-medium">{slot.name}</span>
                      {existing?.hasApiKey && (
                        <Badge variant="secondary" className="font-normal">
                          {t.agentSettings.configuredBadge}
                        </Badge>
                      )}
                      {existing && !existing.enabled && (
                        <Badge variant="outline" className="font-normal text-muted-foreground">
                          {t.agentSettings.disabledBadge}
                        </Badge>
                      )}
                    </div>
                    <a
                      href={slot.consoleUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Get ${slot.name} API key`}
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
                    >
                      <span>{t.agentSettings.apiKeysLink}</span>
                      <ExternalLinkIcon className="size-3" />
                    </a>
                  </div>

                  <div className="flex items-center gap-2">
                    <Switch
                      id={`official-enabled-${slot.key}`}
                      checked={draft.enabled}
                      disabled={slotBusy}
                      onCheckedChange={checked =>
                        setOfficialDrafts(current => ({
                          ...current,
                          [slot.key]: { ...current[slot.key], enabled: checked },
                        }))
                      }
                    />
                    <Label
                      htmlFor={`official-enabled-${slot.key}`}
                      className="cursor-pointer text-xs font-normal"
                    >
                      {t.agentSettings.enabledLabel}
                    </Label>
                  </div>
                </div>

                <Input
                  type="password"
                  autoComplete="new-password"
                  aria-label={`${slot.name} API key`}
                  placeholder={existing?.hasApiKey ? existing.apiKeyMask : slot.keyPlaceholder}
                  value={draft.apiKey}
                  onChange={event =>
                    setOfficialDrafts(current => ({
                      ...current,
                      [slot.key]: { ...current[slot.key], apiKey: event.target.value },
                    }))
                  }
                />

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={slotBusy || !encryptionReady}
                    onClick={() => void handleFetchOfficial(slot)}
                  >
                    {fetchingSlot ? (
                      <Loader2Icon className="animate-spin" />
                    ) : (
                      <RefreshCwIcon />
                    )}
                    {t.agentSettings.fetchModels}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={slotBusy || !encryptionReady}
                    onClick={() => void handleSaveOfficial(slot)}
                  >
                    {savingSlot ? (
                      <Loader2Icon className="animate-spin" />
                    ) : (
                      <SaveIcon />
                    )}
                    {t.agentSettings.saveProviderBtn}
                  </Button>
                </div>
              </Card>
            )
          })}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-sm font-medium">{t.agentSettings.thirdPartyProviders}</h3>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!encryptionReady}
            onClick={openNewCustomDialog}
          >
            <PlusIcon />
            {t.agentSettings.addProvider}
          </Button>
        </div>

        {customProviders.length > 0 && (
          <ul className="divide-y rounded-2xl border">
            {customProviders.map(provider => {
              const providerBusy = busyKeys.has(`delete-provider-${provider.id}`)
              return (
              <li
                key={provider.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-sm"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <AiModelBrandIcon
                      label={provider.name}
                      protocol={provider.protocol}
                      colored
                      className="size-4 shrink-0"
                    />
                    <span className="font-medium">{provider.name}</span>
                    <Badge variant="outline" className="font-normal">
                      {PROTOCOL_LABELS[provider.protocol]}
                    </Badge>
                    {!provider.enabled && (
                      <Badge variant="outline" className="font-normal text-muted-foreground">
                        {t.agentSettings.disabledBadge}
                      </Badge>
                    )}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {provider.baseUrl || t.agentSettings.defaultEndpoint}
                    {provider.hasApiKey ? ` · ${provider.apiKeyMask}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={providerBusy}
                    onClick={() => openEditCustomDialog(provider)}
                  >
                    <PencilIcon />
                    {t.systemSecurity.editProviderBtn}
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t.agentSettings.deleteProviderTitle(provider.name)}
                    disabled={providerBusy}
                    onClick={() => setPendingDeleteProvider(provider)}
                  >
                    {providerBusy ? <Loader2Icon className="animate-spin" /> : <Trash2Icon />}
                  </Button>
                </div>
              </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-sm font-medium">{t.agentSettings.models}</h3>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={providers.length === 0}
            onClick={() =>
              setManualModelDialog({
                providerId: providers[0]?.id ?? '',
                modelId: '',
                label: '',
              })
            }
          >
            <PlusIcon />
            {t.systemSecurity.manualAddModelBtn}
          </Button>
        </div>

        {models.length === 0 ? (
          <Card className="text-sm text-muted-foreground">{t.agentSettings.noModelsYet}</Card>
        ) : (
          <ul className="divide-y rounded-2xl border">
            {models.map(model => {
              const testingModel = busyKeys.has(`test-model-${model.id}`)
              const deletingModel = busyKeys.has(`delete-model-${model.id}`)
              const modelRowBusy = testingModel || deletingModel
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
                      <Badge variant="secondary" className="font-normal">
                        {t.agentSettings.defaultBadge}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {model.providerName} · {PROTOCOL_LABELS[model.protocol]}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={modelRowBusy}
                    onClick={() => void handleTestModel(model)}
                  >
                    {testingModel ? (
                      <Loader2Icon className="animate-spin" />
                    ) : (
                      <FlaskConicalIcon />
                    )}
                    {testingModel
                      ? t.systemSecurity.testingModelBtn
                      : t.systemSecurity.testModelBtn}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={modelRowBusy}
                    onClick={() => setPendingDeleteModel(model)}
                  >
                    {deletingModel ? <Loader2Icon className="animate-spin" /> : <Trash2Icon />}
                    {t.agentSettings.removeBtn}
                  </Button>
                </div>
              </li>
              )
            })}
          </ul>
        )}
      </div>

      {/* 第三方供应商创建/编辑弹窗（不含无状态开关，默认 false） */}
      <Dialog
        open={customDialogDraft !== null}
        onOpenChange={open => {
          if (!open) setCustomDialogDraft(null)
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {customDialogDraft?.id
                ? t.agentSettings.editProviderTitle(customDialogDraft.name || '')
                : t.agentSettings.addThirdPartyProvider}
            </DialogTitle>
          </DialogHeader>

          {customDialogDraft && (
            <div className="space-y-4 py-1 text-sm">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="custom-provider-name">{t.agentSettings.providerName}</Label>
                  <Input
                    id="custom-provider-name"
                    placeholder="DeepSeek / SiliconFlow / OpenRouter"
                    value={customDialogDraft.name}
                    onChange={event =>
                      setCustomDialogDraft(current =>
                        current ? { ...current, name: event.target.value } : null,
                      )
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="custom-provider-protocol">{t.agentSettings.protocol}</Label>
                  <Select
                    value={customDialogDraft.protocol}
                    onValueChange={value =>
                      setCustomDialogDraft(current =>
                        current ? { ...current, protocol: value as LlmProtocol } : null,
                      )
                    }
                  >
                    <SelectTrigger id="custom-provider-protocol" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LLM_PROTOCOLS.map(protocol => (
                        <SelectItem key={protocol} value={protocol}>
                          {PROTOCOL_LABELS[protocol]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="custom-provider-base-url">{t.agentSettings.baseUrl}</Label>
                  <Input
                    id="custom-provider-base-url"
                    placeholder={PROTOCOL_URL_PLACEHOLDERS[customDialogDraft.protocol]}
                    value={customDialogDraft.baseUrl}
                    onChange={event =>
                      setCustomDialogDraft(current =>
                        current ? { ...current, baseUrl: event.target.value } : null,
                      )
                    }
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="provider-api-key">{t.agentSettings.apiKeyLabel}</Label>
                  <Input
                    id="provider-api-key"
                    type="password"
                    autoComplete="new-password"
                    placeholder={
                      customDialogDraft.id
                        ? providers.find(item => item.id === customDialogDraft.id)?.apiKeyMask ||
                          PROTOCOL_KEY_PLACEHOLDERS[customDialogDraft.protocol]
                        : PROTOCOL_KEY_PLACEHOLDERS[customDialogDraft.protocol]
                    }
                    value={customDialogDraft.apiKey}
                    onChange={event =>
                      setCustomDialogDraft(current =>
                        current ? { ...current, apiKey: event.target.value } : null,
                      )
                    }
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Switch
                  id="custom-provider-enabled"
                  checked={customDialogDraft.enabled}
                  onCheckedChange={checked =>
                    setCustomDialogDraft(current =>
                      current ? { ...current, enabled: checked } : null,
                    )
                  }
                />
                <Label htmlFor="custom-provider-enabled" className="cursor-pointer font-normal">
                  {t.agentSettings.enabledLabel}
                </Label>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:justify-between">
            <Button
              type="button"
              variant="outline"
              disabled={busyKeys.has('custom-fetch') || busyKeys.has('custom-save') || !encryptionReady}
              onClick={() => void handleFetchCustomProvider()}
            >
              {busyKeys.has('custom-fetch') ? (
                <Loader2Icon className="animate-spin" />
              ) : (
                <RefreshCwIcon />
              )}
              {t.agentSettings.fetchModels}
            </Button>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCustomDialogDraft(null)}
              >
                {t.common.cancel}
              </Button>
              <Button
                type="button"
                disabled={busyKeys.has('custom-fetch') || busyKeys.has('custom-save') || !encryptionReady}
                onClick={() => void handleSaveCustomProvider()}
              >
                {busyKeys.has('custom-save') ? (
                  <Loader2Icon className="animate-spin" />
                ) : (
                  <SaveIcon />
                )}
                {t.agentSettings.saveProviderFull}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 上游模型拉取与批量导入弹窗 */}
      <Dialog
        open={fetchDialog !== null}
        onOpenChange={open => {
          if (!open) setFetchDialog(null)
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {fetchDialog ? t.systemSecurity.fetchModelsDialogTitle(fetchDialog.providerName) : ''}
            </DialogTitle>
          </DialogHeader>

          {fetchDialog && (() => {
            const existingModelIds = new Set(
              models
                .filter(item => item.providerId === fetchDialog.providerId)
                .map(item => item.modelId),
            )
            const normalizedQuery = fetchDialog.query.trim().toLowerCase()
            const visibleModels = normalizedQuery
              ? fetchDialog.models.filter(id => id.toLowerCase().includes(normalizedQuery))
              : fetchDialog.models
            const selectableVisible = visibleModels.filter(id => !existingModelIds.has(id))

            return (
              <div className="space-y-3 py-1 text-sm">
                <Input
                  type="search"
                  aria-label={t.agentSettings.filterDiscoveredModelsPlaceholder}
                  placeholder={t.agentSettings.filterDiscoveredModelsPlaceholder}
                  value={fetchDialog.query}
                  onChange={event =>
                    setFetchDialog(current =>
                      current ? { ...current, query: event.target.value } : null,
                    )
                  }
                />

                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">
                    {t.agentSettings.discoveredModelsCount(fetchDialog.models.length)}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={selectableVisible.length === 0}
                      onClick={() =>
                        setFetchDialog(current =>
                          current
                            ? {
                                ...current,
                                selected: [...new Set([...current.selected, ...selectableVisible])],
                              }
                            : null,
                        )
                      }
                    >
                      <CheckSquareIcon />
                      {t.agentSettings.selectAllAvailable(selectableVisible.length)}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={fetchDialog.selected.length === 0}
                      onClick={() =>
                        setFetchDialog(current => (current ? { ...current, selected: [] } : null))
                      }
                    >
                      {t.agentSettings.clearSelection}
                    </Button>
                  </div>
                </div>

                <div className="max-h-72 space-y-1.5 overflow-y-auto rounded-xl border p-3">
                  {visibleModels.map(modelId => {
                    const alreadyAdded = existingModelIds.has(modelId)
                    const checked = alreadyAdded || fetchDialog.selected.includes(modelId)
                    return (
                      <label
                        key={modelId}
                        className={
                          alreadyAdded
                            ? 'flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-muted-foreground'
                            : 'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-muted/50'
                        }
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Checkbox
                            checked={checked}
                            disabled={alreadyAdded}
                            onCheckedChange={nextChecked =>
                              setFetchDialog(current => {
                                if (!current) return null
                                const nextSelected = nextChecked
                                  ? [...new Set([...current.selected, modelId])]
                                  : current.selected.filter(id => id !== modelId)
                                return { ...current, selected: nextSelected }
                              })
                            }
                          />
                          <span className="truncate font-mono text-xs">{modelId}</span>
                        </span>
                        {alreadyAdded && (
                          <Badge variant="secondary" className="shrink-0 font-normal text-muted-foreground">
                            {t.agentSettings.alreadyAddedBadge}
                          </Badge>
                        )}
                      </label>
                    )
                  })}
                </div>
              </div>
            )
          })()}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFetchDialog(null)}>
              {t.common.cancel}
            </Button>
            <Button
              type="button"
              disabled={!fetchDialog || fetchDialog.selected.length === 0 || busyKeys.has('import-models')}
              onClick={() => void handleImportModels()}
            >
              {busyKeys.has('import-models')
                ? t.agentSettings.importingModels
                : t.agentSettings.importSelectedCount(fetchDialog?.selected.length ?? 0)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 手动添加模型弹窗 */}
      <Dialog
        open={manualModelDialog !== null}
        onOpenChange={open => {
          if (!open) setManualModelDialog(null)
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t.systemSecurity.manualAddModelTitle}</DialogTitle>
          </DialogHeader>

          {manualModelDialog && (
            <div className="space-y-4 py-1 text-sm">
              <div className="space-y-1.5">
                <Label htmlFor="manual-model-provider">{t.agentSettings.providerLabel}</Label>
                <Select
                  value={manualModelDialog.providerId}
                  onValueChange={value =>
                    setManualModelDialog(current =>
                      current ? { ...current, providerId: value } : null,
                    )
                  }
                >
                  <SelectTrigger id="manual-model-provider" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {providers.map(provider => (
                      <SelectItem key={provider.id} value={provider.id}>
                        {provider.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="manual-model-id">{t.agentSettings.modelIdLabel}</Label>
                  <Input
                    id="manual-model-id"
                    placeholder="gpt-5 / claude-sonnet-4-5 / gemini-2.5-pro"
                    value={manualModelDialog.modelId}
                    onChange={event =>
                      setManualModelDialog(current =>
                        current ? { ...current, modelId: event.target.value } : null,
                      )
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="manual-model-label">{t.agentSettings.displayLabel}</Label>
                  <Input
                    id="manual-model-label"
                    placeholder={t.agentSettings.optionalPlaceholder}
                    value={manualModelDialog.label}
                    onChange={event =>
                      setManualModelDialog(current =>
                        current ? { ...current, label: event.target.value } : null,
                      )
                    }
                  />
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setManualModelDialog(null)}>
              {t.common.cancel}
            </Button>
            <Button
              type="button"
              disabled={
                !manualModelDialog?.providerId ||
                !manualModelDialog?.modelId.trim() ||
                busyKeys.has('add-manual-model')
              }
              onClick={() => void handleSaveManualModel()}
            >
              {busyKeys.has('add-manual-model') ? (
                <Loader2Icon className="animate-spin" />
              ) : (
                <PlusIcon />
              )}
              {t.agentSettings.addBtn}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={pendingDeleteProvider !== null}
        onOpenChange={open => {
          if (!open) setPendingDeleteProvider(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingDeleteProvider
                ? t.agentSettings.deleteProviderTitle(pendingDeleteProvider.name)
                : ''}
            </AlertDialogTitle>
            <AlertDialogDescription>{t.agentSettings.deleteProviderDesc}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (pendingDeleteProvider) void handleDeleteProvider(pendingDeleteProvider)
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
              {pendingDeleteModel
                ? t.agentSettings.deleteModelTitle(pendingDeleteModel.label || pendingDeleteModel.modelId)
                : ''}
            </AlertDialogTitle>
            <AlertDialogDescription>{t.agentSettings.deleteModelDesc}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (pendingDeleteModel) void handleDeleteModel(pendingDeleteModel)
              }}
            >
              {t.agentSettings.removeBtn}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
