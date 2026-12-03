'use client'

import { useState, useSyncExternalStore } from 'react'
import { CheckIcon, CopyIcon, ExternalLinkIcon, KeyRoundIcon, Loader2Icon, SearchIcon } from 'lucide-react'
import { GitHubBrandIcon } from '@/components/icons/brand-icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useI18n } from '@/lib/i18n'

const emptySubscribe = () => () => {}

function useBrowserOrigin(fallbackOrigin: string): string {
  return useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => fallbackOrigin,
  )
}

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '')
}

function CopyButton({ value, label }: { value: string; label?: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)

  async function handleCopy() {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // 忽略无剪贴板权限时的错误，保留文本选中复制。
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={() => void handleCopy()} disabled={!value}>
      {copied ? <CheckIcon /> : <CopyIcon />}
      {copied ? t.authUi.copied : (label ?? t.authUi.copy)}
    </Button>
  )
}

function CopyableCodeRow({ label, value }: { label?: string; value: string }) {
  return (
    <div className="space-y-1">
      {label && <p className="text-xs text-muted-foreground">{label}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/40 px-3.5 py-2.5">
        <code className="text-xs break-all text-foreground">{value}</code>
        <CopyButton value={value} />
      </div>
    </div>
  )
}

function generateBase64Secret(): string {
  const bytes = new Uint8Array(32)
  window.crypto.getRandomValues(bytes)
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return window.btoa(binary)
}

export function GitHubIdLookup() {
  const { t } = useI18n()
  const [username, setUsername] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ id: string; login: string } | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleLookup(event?: React.FormEvent) {
    event?.preventDefault()
    const clean = username.trim().replace(/^@+/, '')
    if (!clean) return

    setLoading(true)
    setError(null)
    setResult(null)

    try {
      const response = await fetch(`https://api.github.com/users/${encodeURIComponent(clean)}`, {
        headers: { Accept: 'application/vnd.github+json' },
      })
      if (response.status === 404) {
        setError(t.authUi.githubUserNotFound(clean))
        return
      }
      if (!response.ok) {
        setError(t.authUi.githubApiError(response.status))
        return
      }
      const payload = (await response.json()) as { id?: number; login?: string }
      if (typeof payload.id !== 'number') {
        setError(t.authUi.githubNumericIdError)
        return
      }
      setResult({ id: String(payload.id), login: payload.login || clean })
    } catch {
      setError(t.authUi.githubNetworkError)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-3">
      <form onSubmit={event => void handleLookup(event)} className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1 space-y-1.5">
          <Label htmlFor="github-id-lookup-username">{t.authUi.githubUsernameLabel}</Label>
          <Input
            id="github-id-lookup-username"
            placeholder="octocat"
            value={username}
            onChange={event => setUsername(event.target.value)}
          />
        </div>
        <Button type="submit" variant="outline" disabled={loading || !username.trim()}>
          {loading ? <Loader2Icon className="size-4 animate-spin" /> : <SearchIcon className="size-4" />}
          {t.authUi.lookupIdBtn}
        </Button>
      </form>

      {result && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/40 px-3.5 py-2.5 text-sm">
          <div className="space-y-0.5">
            <span className="text-xs text-muted-foreground">@{result.login} · ADMIN_GITHUB_ID</span>
            <p className="font-mono font-medium text-foreground">{result.id}</p>
          </div>
          <CopyButton value={result.id} />
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

export function AuthSecretGenerator() {
  const { t } = useI18n()
  const [secret, setSecret] = useState('')

  function handleGenerate() {
    setSecret(generateBase64Secret())
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={handleGenerate}>
          <KeyRoundIcon />
          {secret ? t.authUi.regenerateSecret : t.authUi.generateSecret}
        </Button>
        {secret && <CopyButton value={secret} />}
      </div>
      {secret && (
        <p className="rounded-xl border bg-muted/40 px-3.5 py-2 font-mono text-xs break-all text-foreground">
          {secret}
        </p>
      )}
    </div>
  )
}

export function CallbackUrlBox({ fallbackOrigin = '' }: { fallbackOrigin?: string }) {
  const origin = normalizeOrigin(useBrowserOrigin(fallbackOrigin))
  const callbackUrl = origin ? `${origin}/api/auth/callback/github` : '/api/auth/callback/github'

  return <CopyableCodeRow value={callbackUrl} />
}

export function AdminOAuthSetupGuide({ fallbackOrigin = '' }: { fallbackOrigin?: string }) {
  const { t } = useI18n()
  const origin = normalizeOrigin(useBrowserOrigin(fallbackOrigin))
  const homepageUrl = origin || '/'
  const requiredEnvVariables = [
    { name: 'GITHUB_CLIENT_ID', kind: t.authUi.envKindPlain, source: t.authUi.envClientIdSource },
    { name: 'GITHUB_CLIENT_SECRET', kind: t.authUi.envKindSecret, source: t.authUi.envClientSecretSource },
    { name: 'ADMIN_GITHUB_ID', kind: t.authUi.envKindPlain, source: t.authUi.envAdminIdSource },
    { name: 'AUTH_SECRET', kind: t.authUi.envKindSecret, source: t.authUi.envAuthSecretSource },
  ] as const

  return (
    <div className="space-y-6 rounded-2xl border p-5 text-sm">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 font-medium text-foreground">
          <GitHubBrandIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>{t.authUi.oauthSetupTitle}</span>
        </h2>
        <p className="text-sm text-muted-foreground">
          {t.authUi.oauthSetupDescPrefix} <code>/admin</code> {t.authUi.oauthSetupDescSuffix}
        </p>
      </div>

      <section className="space-y-3 border-t pt-4">
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">{t.authUi.step1Title}</p>
          <p className="text-sm text-muted-foreground">
            {t.authUi.step1OpenPrefix}{' '}
            <a
              href="https://github.com/settings/applications/new"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4"
            >
              <GitHubBrandIcon className="size-3.5 shrink-0" aria-hidden="true" />
              {t.authUi.step1LinkText}
              <ExternalLinkIcon className="size-3.5" />
            </a>
            {t.authUi.step1Mid} <strong className="font-medium text-foreground">{t.authUi.step1AppNameStrong}</strong> {t.authUi.step1SuchAs}{' '}
            <code className="text-foreground">Nimora</code>
            {t.authUi.step1Tail}
          </p>
        </div>

        <CopyableCodeRow label={t.authUi.homepageUrlLabel} value={homepageUrl} />
        <CopyableCodeRow
          label={t.authUi.callbackUrlLabel}
          value={origin ? `${origin}/api/auth/callback/github` : '/api/auth/callback/github'}
        />

        <p className="text-sm text-muted-foreground">
          {t.authUi.step1RegisterClick} <strong className="font-medium text-foreground">{t.authUi.step1RegisterStrong}</strong>
          {t.authUi.step1RegisterCopy}{' '}
          <strong className="font-medium text-foreground">{t.authUi.step1ClientIdStrong}</strong>
          {t.authUi.step1ThenClick}{' '}
          <strong className="font-medium text-foreground">{t.authUi.step1GenerateSecretStrong}</strong>{' '}
          {t.authUi.step1Finish}
        </p>
      </section>

      <section className="space-y-2.5 border-t pt-4">
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">{t.authUi.step2Title}</p>
          <p className="text-sm text-muted-foreground">
            {t.authUi.step2Desc}
          </p>
        </div>
        <GitHubIdLookup />
      </section>

      <section className="space-y-2.5 border-t pt-4">
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">{t.authUi.step3Title}</p>
          <p className="text-sm text-muted-foreground">
            {t.authUi.step3Desc}
          </p>
        </div>
        <AuthSecretGenerator />
      </section>

      <section className="space-y-3 border-t pt-4 text-sm text-muted-foreground">
        <div className="space-y-1">
          <p className="font-medium text-foreground">{t.authUi.step4Title}</p>
          <p>
            {t.authUi.step4DescPrefix} <code className="text-foreground">.env</code>{' '}
            {t.authUi.step4DescSuffix}
          </p>
        </div>

        <ul className="space-y-2">
          {requiredEnvVariables.map(variable => (
            <li
              key={variable.name}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 px-3.5 py-2.5"
            >
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="font-medium text-foreground">{variable.name}</code>
                  <span className="rounded bg-background px-1.5 py-0.5 text-xs text-muted-foreground">
                    {variable.kind}
                  </span>
                </div>
                <p className="text-xs">{variable.source}</p>
              </div>
              <CopyButton value={variable.name} label={t.authUi.copyNameLabel} />
            </li>
          ))}
        </ul>

        <p>
          {t.authUi.step4FooterPrefix}{' '}
          <code className="text-foreground">/admin/settings</code> {t.authUi.step4FooterSuffix}
        </p>
      </section>
    </div>
  )
}
