'use client'

import { useCallback, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { BotIcon, ShieldBanIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { routes } from '@/lib/routes'
import { authClient } from '@/modules/auth/client'
import { isAdminViewer, isBlockedViewer, type ViewerSessionShape } from '@/modules/auth/model'
import { AuthButton } from '@/modules/auth/ui/auth-button'
import type { AgentModelOption, AgentProtocol, AgentQuotaStatus } from '../model'
import { AgentWorkspace } from './agent-workspace'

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
 * 管理员始终可见完整写作助手；开启公开 AI 对话后，已登录访客可见只读助手（含配额统计），未登录访客可直接在抽屉内登录 GitHub。
 */
export function SiteAgentDrawer({
  configured,
  databaseConfigured,
  protocol,
  model,
  models = [],
  publicChatEnabled = false,
  publicConfigured = false,
  publicModel = '',
  publicModels = [],
}: {
  configured: boolean
  databaseConfigured: boolean
  protocol?: AgentProtocol
  model: string
  models?: AgentModelOption[]
  publicChatEnabled?: boolean
  publicConfigured?: boolean
  publicModel?: string
  publicModels?: AgentModelOption[]
}) {
  const pathname = usePathname()
  const router = useRouter()
  const session = authClient.useSession()
  const [open, setOpen] = useState(false)
  const [quotaStatus, setQuotaStatus] = useState<AgentQuotaStatus | null>(null)
  const [fetchedPublic, setFetchedPublic] = useState<{
    configured: boolean
    defaultModel: string
    models: AgentModelOption[]
  } | null>(null)

  const sessionData = session.data as ViewerSessionShape | null | undefined
  const isAdmin = isAdminViewer(sessionData)
  const isSignedIn = Boolean(sessionData?.user)
  const isBlocked = isBlockedViewer(sessionData) || Boolean(quotaStatus?.blocked)

  const refreshQuota = useCallback(async () => {
    if (!databaseConfigured || !isSignedIn || isAdmin) return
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
                  dailyRequestLimit: 0,
                  dailyTokenLimit: 0,
                  usedRequests: 0,
                  usedTokens: 0,
                  remainingRequests: 0,
                  remainingTokens: 0,
                  cooldownSeconds: 0,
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
  }, [databaseConfigured, isAdmin, isSignedIn, publicChatEnabled])

  if (!isAdmin && !publicChatEnabled) return null

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen)
    if (nextOpen && isSignedIn && !isAdmin) {
      void refreshQuota()
    }
  }

  const routeContext = extractAgentPostContext(pathname)
  const resolvedPublicConfigured = fetchedPublic?.configured ?? publicConfigured
  const resolvedPublicModel = fetchedPublic?.defaultModel ?? publicModel
  const resolvedPublicModels = fetchedPublic?.models ?? publicModels

  function handleDraftSaved(saved: { id: string }) {
    window.dispatchEvent(new CustomEvent('nimora:draft-saved', { detail: { postId: saved.id } }))
    router.refresh()
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label="Agent assistant">
          <BotIcon />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="w-full max-w-[95vw] sm:w-[34rem] sm:max-w-[34rem]"
      >
        <SheetTitle className="px-0 pr-8">Agent assistant</SheetTitle>
        <SheetDescription className="sr-only">
          AI assistant drawer scoped to the current workspace context.
        </SheetDescription>

        {isAdmin ? (
          <AgentWorkspace
            key={`admin:${routeContext?.postId ?? 'site'}`}
            mode="admin"
            variant="drawer"
            configured={configured}
            databaseConfigured={databaseConfigured}
            protocol={protocol}
            model={model}
            models={models}
            contextPost={routeContext ? { id: routeContext.postId } : undefined}
            onDraftSaved={handleDraftSaved}
          />
        ) : !isSignedIn ? (
          <div className="mt-4 flex flex-col items-start gap-4 rounded-xl border bg-muted/30 p-5">
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-foreground">Sign in to use the site assistant</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Sign in with your GitHub account to chat with public read-only models about published articles, gallery works, and projects.
              </p>
            </div>
            <AuthButton
              action="sign-in"
              callbackURL={pathname}
              errorCallbackURL={pathname}
              label="Sign in with GitHub"
            />
          </div>
        ) : isBlocked ? (
          <div
            role="alert"
            className="mt-4 flex flex-col items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-5 text-sm text-destructive"
          >
            <div className="flex items-center gap-2 font-medium">
              <ShieldBanIcon className="size-4" />
              <span>AI chat access restricted</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Your account has been restricted by the site administrator from using the AI assistant.
            </p>
          </div>
        ) : (
          <AgentWorkspace
            key={`public:${routeContext?.mode === 'reading' ? routeContext.postId : 'site'}`}
            mode="public"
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
