'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { usePathname, useRouter } from 'next/navigation'
import { BotIcon, Loader2Icon, ShieldAlertIcon, ShieldBanIcon } from 'lucide-react'
import { NimoraBrandIcon } from '@/components/icons/brand-icons'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import {
  AGENT_INLINE_ASK_EVENT,
  AGENT_SETTINGS_UPDATED_EVENT,
  getCurrentLiveWritingContext,
  notifyAgentDraftSaved,
  WRITING_DRAFT_CONTEXT_EVENT,
  type AgentInlineAskPayload,
  type LiveWritingDraftContext,
} from '@/lib/writing-context-bridge'
import { authClient } from '@/modules/auth/client'
import { isAdminViewer, isBlockedViewer, type ViewerSessionShape } from '@/modules/auth/model'
import type { AgentModelOption, AgentProtocol, AgentQuotaStatus } from '../model'

function DrawerLoadingFallback() {
  const { t } = useI18n()
  return (
    <div className="flex flex-1 items-center justify-center gap-2 p-6 text-sm text-muted-foreground">
      <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
      <span>{t.agent.loadingAssistant}</span>
    </div>
  )
}

const LazyAgentWorkspace = dynamic(
  () => import('./agent-workspace').then(module => module.AgentWorkspace),
  {
    ssr: false,
    loading: () => <DrawerLoadingFallback />,
  },
)

const UUID_PATH_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function extractAgentPostContext(pathname: string): { postId: string; mode: 'editing' | 'reading' } | null {
  if (pathname.startsWith('/admin/posts/')) {
    const candidate = pathname.slice('/admin/posts/'.length).split('/')[0]
    if (candidate && UUID_PATH_PATTERN.test(candidate)) {
      return { postId: candidate, mode: 'editing' }
    }
  }
  if (pathname.startsWith('/blog/')) {
    const candidate = pathname.slice('/blog/'.length).split('/')[0]
    if (candidate && UUID_PATH_PATTERN.test(candidate)) {
      return { postId: candidate, mode: 'reading' }
    }
  }
  return null
}

/**
 * 挂载在全站页头右侧的 Agent 抽屉入口。
 * 对所有未打开抽屉的页面不加载重型对话框与高亮依赖，也不向公开 HTML 泄露管理员模型清单；
 * 管理员打开后按需拉取私有模型清单，访客按开启状态展示引导或只读对话与剩余配额。
 */
export function SiteAgentDrawer({
  configured,
  databaseConfigured,
  protocol,
  model = '',
  models = [],
  publicChatEnabled = false,
  publicConfigured = false,
  publicModel = '',
  publicModels = [],
}: {
  configured?: boolean
  databaseConfigured: boolean
  protocol?: AgentProtocol
  model?: string
  models?: AgentModelOption[]
  publicChatEnabled?: boolean
  publicConfigured?: boolean
  publicModel?: string
  publicModels?: AgentModelOption[]
}) {
  const pathname = usePathname()
  const router = useRouter()
  const { t } = useI18n()
  const session = authClient.useSession()
  const [open, setOpen] = useState(false)
  const [pendingSelection, setPendingSelection] = useState<{
    id: number
    postId: string | null
    text: string
  } | null>(null)
  const selectionSeqRef = useRef(0)
  const [liveDraftContext, setLiveDraftContext] = useState<LiveWritingDraftContext>(() =>
    getCurrentLiveWritingContext(),
  )
  const [quotaStatus, setQuotaStatus] = useState<AgentQuotaStatus | null>(null)
  const [fetchedAdmin, setFetchedAdmin] = useState<{
    configured: boolean
    protocol?: AgentProtocol
    defaultModel: string
    models: AgentModelOption[]
  } | null>(null)
  const [fetchedPublic, setFetchedPublic] = useState<{
    configured: boolean
    defaultModel: string
    models: AgentModelOption[]
  } | null>(null)

  const sessionData = session.data as ViewerSessionShape | null | undefined
  const isAdmin = isAdminViewer(sessionData)
  const isSignedIn = Boolean(sessionData?.user)
  const isBlocked = isBlockedViewer(sessionData) || Boolean(quotaStatus?.blocked)

  const refreshAdminModels = useCallback(async () => {
    if (!databaseConfigured || !isAdmin) return
    try {
      const response = await fetch(routes.admin.agentModelsApi, { cache: 'no-store' })
      if (!response.ok) return
      const payload = (await response.json()) as {
        configured?: boolean
        protocol?: AgentProtocol
        defaultModel?: string
        models?: AgentModelOption[]
      }
      if (typeof payload.configured === 'boolean' && Array.isArray(payload.models)) {
        setFetchedAdmin({
          configured: payload.configured,
          protocol: payload.protocol,
          defaultModel: payload.defaultModel ?? '',
          models: payload.models,
        })
      }
    } catch {
      // 静默忽略后台模型同步失败
    }
  }, [databaseConfigured, isAdmin])

  const refreshQuota = useCallback(async () => {
    if (!databaseConfigured || isAdmin) return
    try {
      const response = await fetch(routes.agentQuotaApi, { cache: 'no-store' })
      if (!response.ok) {
        if (response.status === 403) {
          setQuotaStatus(current =>
            current
              ? { ...current, blocked: true }
              : {
                  enabled: publicChatEnabled,
                  blocked: true,
                  tripped: false,
                  trippedAt: null,
                  trippedReason: null,
                  dailyRequestLimit: 0,
                  dailyTokenLimit: 0,
                  usedRequests: 0,
                  usedTokens: 0,
                  remainingRequests: 0,
                  remainingTokens: 0,
                  maxStepsPerRun: 0,
                  resetsAt: '',
                },
          )
        }
        return
      }
      const payload = (await response.json()) as {
        quota?: AgentQuotaStatus
        configured?: boolean
        defaultModel?: string
        models?: AgentModelOption[]
      }
      if (payload.quota) setQuotaStatus(payload.quota)
      if (typeof payload.configured === 'boolean' && Array.isArray(payload.models)) {
        setFetchedPublic({
          configured: payload.configured,
          defaultModel: payload.defaultModel ?? '',
          models: payload.models,
        })
      }
    } catch {
      // 静默忽略配额刷新错误
    }
  }, [databaseConfigured, isAdmin, publicChatEnabled])

  useEffect(() => {
    const handleWritingContext = (event: Event) => {
      const detail = (event as CustomEvent<LiveWritingDraftContext>).detail ?? null
      setLiveDraftContext(detail)
    }
    window.addEventListener(WRITING_DRAFT_CONTEXT_EVENT, handleWritingContext)
    return () => window.removeEventListener(WRITING_DRAFT_CONTEXT_EVENT, handleWritingContext)
  }, [])

  useEffect(() => {
    if (!isAdmin) return
    const handleSettingsUpdated = () => {
      void refreshAdminModels()
    }
    window.addEventListener(AGENT_SETTINGS_UPDATED_EVENT, handleSettingsUpdated)
    return () => window.removeEventListener(AGENT_SETTINGS_UPDATED_EVENT, handleSettingsUpdated)
  }, [isAdmin, refreshAdminModels])

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen)
      if (!nextOpen) return
      if (isAdmin) {
        if (configured === undefined || fetchedAdmin !== null) {
          void refreshAdminModels()
        }
        return
      }
      void refreshQuota()
    },
    [configured, fetchedAdmin, isAdmin, refreshAdminModels, refreshQuota],
  )

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('drawer') !== 'agent') return
    params.delete('drawer')
    const nextSearch = params.toString()
    const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`
    window.history.replaceState(null, '', cleanUrl)
    const frame = window.requestAnimationFrame(() => handleOpenChange(true))
    return () => window.cancelAnimationFrame(frame)
  }, [handleOpenChange])

  useEffect(() => {
    if (!isAdmin) return
    const handleInlineAsk = (event: Event) => {
      const detail = (event as CustomEvent<AgentInlineAskPayload>).detail
      const selected = detail?.selectedText?.trim()
      if (!selected) return
      selectionSeqRef.current += 1
      setPendingSelection({
        id: selectionSeqRef.current,
        postId: detail?.postId ?? null,
        text: selected,
      })
      handleOpenChange(true)
    }
    window.addEventListener(AGENT_INLINE_ASK_EVENT, handleInlineAsk)
    return () => window.removeEventListener(AGENT_INLINE_ASK_EVENT, handleInlineAsk)
  }, [handleOpenChange, isAdmin])

  if (!isAdmin && !publicChatEnabled) return null

  const routeContext = extractAgentPostContext(pathname)
  const adminContextPost = liveDraftContext && (!routeContext || liveDraftContext.id === routeContext.postId)
    ? liveDraftContext
    : routeContext
      ? { id: routeContext.postId }
      : undefined
  const activeContextMode: 'editing' | 'reading' | null = liveDraftContext
    ? 'editing'
    : routeContext?.mode ?? null
  const activeContextId = adminContextPost?.id ?? routeContext?.postId ?? null
  const resolvedAdminConfigured = fetchedAdmin?.configured ?? configured ?? false
  const resolvedAdminProtocol = fetchedAdmin?.protocol ?? protocol
  const resolvedAdminModel = fetchedAdmin?.defaultModel ?? model
  const resolvedAdminModels = fetchedAdmin?.models ?? models

  const resolvedPublicConfigured = fetchedPublic?.configured ?? publicConfigured
  const resolvedPublicModel = fetchedPublic?.defaultModel ?? publicModel
  const resolvedPublicModels = fetchedPublic?.models ?? publicModels
  const isCircuitPaused = Boolean(quotaStatus && (!quotaStatus.enabled || quotaStatus.tripped))

  function handleDraftSaved(saved: { id: string }) {
    notifyAgentDraftSaved(saved.id)
    router.refresh()
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={t.agent.drawerTitle}>
          <BotIcon />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="w-full max-w-[95vw] gap-0 p-0 sm:w-[34rem] sm:max-w-[34rem]"
      >
        <div className="flex h-14 shrink-0 items-center gap-2 border-b px-4 pr-12">
          <NimoraBrandIcon className="size-4.5 shrink-0 text-foreground" />
          <SheetTitle className="h-auto px-0 text-sm font-semibold">
            {t.agent.drawerTitle}
          </SheetTitle>
        </div>
        <SheetDescription className="sr-only">
          {isAdmin
            ? activeContextMode && activeContextId
              ? t.agent.adminDescContext(activeContextMode, activeContextId.slice(0, 8))
              : t.agent.adminDescSite
            : routeContext?.mode === 'reading'
              ? t.agent.publicDescContext(routeContext.postId.slice(0, 8))
              : t.agent.publicDescSite}
        </SheetDescription>

        {isAdmin ? (
          <LazyAgentWorkspace
            key={`admin:${adminContextPost?.id ?? 'site'}`}
            mode="admin"
            variant="drawer"
            configured={resolvedAdminConfigured}
            databaseConfigured={databaseConfigured}
            protocol={resolvedAdminProtocol}
            model={resolvedAdminModel}
            models={resolvedAdminModels}
            contextPost={adminContextPost}
            pendingSelection={
              pendingSelection &&
              (!pendingSelection.postId || pendingSelection.postId === (adminContextPost?.id ?? null))
                ? { id: pendingSelection.id, text: pendingSelection.text }
                : null
            }
            onClearPendingSelection={() => setPendingSelection(null)}
            onDraftSaved={handleDraftSaved}
          />
        ) : isBlocked ? (
          <div className="p-4">
            <div
              role="alert"
              className="flex flex-col items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-5 text-sm text-destructive"
            >
              <div className="flex items-center gap-2 font-medium">
                <ShieldBanIcon className="size-4" />
                <span>{t.agent.blockedTitle}</span>
              </div>
              <p className="text-sm text-muted-foreground">
                {t.agent.blockedDesc}
              </p>
            </div>
          </div>
        ) : isCircuitPaused ? (
          <div className="p-4">
            <div
              role="status"
              className="flex flex-col items-start gap-2 rounded-xl border bg-muted/40 p-5 text-sm text-foreground"
            >
              <div className="flex items-center gap-2 font-medium">
                <ShieldAlertIcon className="size-4 text-muted-foreground" />
                <span>{quotaStatus?.tripped ? t.agentSettings.circuitTrippedTitle : t.agent.quotaDisabled}</span>
              </div>
              {quotaStatus?.trippedReason && (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {quotaStatus.trippedReason}
                </p>
              )}
            </div>
          </div>
        ) : (
          <LazyAgentWorkspace
            key={`public:${routeContext?.mode === 'reading' ? routeContext.postId : 'site'}`}
            mode="public"
            anonymous={!isSignedIn}
            variant="drawer"
            configured={resolvedPublicConfigured}
            databaseConfigured={databaseConfigured}
            model={resolvedPublicModel}
            models={resolvedPublicModels}
            quotaStatus={quotaStatus}
            onQuotaRefresh={() => void refreshQuota()}
            contextPost={routeContext?.mode === 'reading' ? { id: routeContext.postId } : undefined}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}
