'use client'

import type { Route } from 'next'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeftIcon, Loader2Icon, RefreshCwIcon, ShieldCheckIcon, TerminalIcon, UserIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useActionFeedback } from '@/hooks/useActionFeedback'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'

type DevRole = 'admin' | 'member'

type DevLoginResponse = {
  status?: 'ok' | 'issued' | 'invalid' | 'expired' | 'locked' | 'forbidden' | 'error'
  role?: DevRole
}

type DevTerminalLoginProps = {
  redirectTo?: string
  onBack?: () => void
}

/**
 * 仅本地开发态渲染的「终端一次性口令」登录表单：
 * 口令只打印在运行 `next dev` 的服务端终端中，输入后换取真实的 Better Auth Session Cookie。
 */
export function DevTerminalLogin({ redirectTo, onBack }: DevTerminalLoginProps = {}) {
  const router = useRouter()
  const { t } = useI18n()
  const { notify } = useActionFeedback()
  const [code, setCode] = useState('')
  const [pendingRole, setPendingRole] = useState<DevRole | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const busy = pendingRole !== null || refreshing

  async function submitRole(role: DevRole) {
    const trimmed = code.trim()
    if (!trimmed || busy) return
    setPendingRole(role)
    setErrorMessage(null)

    try {
      const response = await fetch(routes.devLoginApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', code: trimmed, role }),
      })
      const payload = (await response.json().catch(() => ({}))) as DevLoginResponse

      if (response.ok && payload.status === 'ok') {
        const destination =
          role === 'admin'
            ? (redirectTo ?? routes.admin.home)
            : (redirectTo && !redirectTo.startsWith(routes.admin.home) ? redirectTo : routes.home)
        router.replace(destination as Route)
        router.refresh()
        return
      }

      const reasonMessage =
        payload.status === 'expired'
          ? t.authUi.devLoginErrExpired
          : payload.status === 'locked'
            ? t.authUi.devLoginErrLocked
            : payload.status === 'invalid'
              ? t.authUi.devLoginErrInvalid
              : t.authUi.devLoginErrFailed

      setErrorMessage(reasonMessage)
      notify({ status: 'error', message: reasonMessage })
      setPendingRole(null)
    } catch {
      setErrorMessage(t.authUi.devLoginErrFailed)
      notify({ status: 'error', message: t.authUi.devLoginErrFailed })
      setPendingRole(null)
    }
  }

  async function handleRefreshCode() {
    if (busy) return
    setRefreshing(true)
    setErrorMessage(null)
    try {
      const response = await fetch(routes.devLoginApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'issue' }),
      })
      if (!response.ok) {
        setErrorMessage(t.authUi.devLoginErrFailed)
        notify({ status: 'error', message: t.authUi.devLoginErrFailed })
        return
      }
      setCode('')
      notify({ status: 'success', message: t.authUi.devLoginRefreshed })
    } catch {
      setErrorMessage(t.authUi.devLoginErrFailed)
      notify({ status: 'error', message: t.authUi.devLoginErrFailed })
    } finally {
      setRefreshing(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void submitRole('admin')
  }

  return (
    <section aria-label={t.authUi.devLoginTitle} className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TerminalIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-sm font-medium text-foreground">{t.authUi.devLoginTitle}</h2>
            <Badge variant="outline" className="font-mono text-[11px] font-normal">
              {t.authUi.devLoginBadge}
            </Badge>
          </div>
          {onBack && (
            <Button
              type="button"
              variant="quiet"
              size="text"
              disabled={busy}
              onClick={onBack}
              className="text-xs"
            >
              <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
              <span>{t.authUi.devLoginBackBtn}</span>
            </Button>
          )}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t.authUi.devLoginDesc}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="dev-terminal-code" className="text-xs text-muted-foreground">
              {t.authUi.devLoginCodeLabel}
            </Label>
            <Button
              type="button"
              variant="quiet"
              size="text"
              disabled={busy}
              onClick={() => void handleRefreshCode()}
              className="text-xs"
            >
              <RefreshCwIcon className={refreshing ? 'size-3.5 animate-spin' : 'size-3.5'} aria-hidden="true" />
              <span>{t.authUi.devLoginRefreshBtn}</span>
            </Button>
          </div>
          <Input
            id="dev-terminal-code"
            name="code"
            type="text"
            value={code}
            onChange={event => setCode(event.target.value)}
            placeholder={t.authUi.devLoginCodePlaceholder}
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            autoFocus
            disabled={busy}
            className="font-mono tracking-widest uppercase"
          />
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button
            type="submit"
            disabled={busy || !code.trim()}
            aria-busy={pendingRole === 'admin'}
            className="w-full"
          >
            {pendingRole === 'admin' ? (
              <Loader2Icon className="animate-spin" aria-hidden="true" />
            ) : (
              <ShieldCheckIcon aria-hidden="true" />
            )}
            <span>{pendingRole === 'admin' ? t.authUi.devLoginSubmitting : t.authUi.devLoginAdminBtn}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || !code.trim()}
            aria-busy={pendingRole === 'member'}
            onClick={() => void submitRole('member')}
            className="w-full"
          >
            {pendingRole === 'member' ? (
              <Loader2Icon className="animate-spin" aria-hidden="true" />
            ) : (
              <UserIcon aria-hidden="true" />
            )}
            <span>{pendingRole === 'member' ? t.authUi.devLoginSubmitting : t.authUi.devLoginMemberBtn}</span>
          </Button>
        </div>

        {errorMessage && (
          <p role="alert" className="text-xs text-destructive">
            {errorMessage}
          </p>
        )}
      </form>
    </section>
  )
}
