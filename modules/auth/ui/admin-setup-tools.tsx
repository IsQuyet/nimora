'use client'

import { useState, useSyncExternalStore } from 'react'
import { CheckIcon, CopyIcon, ExternalLinkIcon, KeyRoundIcon, Loader2Icon, SearchIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/primitives/field'

const emptySubscribe = () => () => {}

const REQUIRED_ENV_VARIABLES = [
  { name: 'GITHUB_CLIENT_ID', kind: 'Plain / Config', source: 'Client ID from GitHub OAuth App (Step 1)' },
  { name: 'GITHUB_CLIENT_SECRET', kind: 'Secret', source: 'Client secret generated in Step 1' },
  { name: 'ADMIN_GITHUB_ID', kind: 'Plain / Config', source: 'Numeric user ID looked up in Step 2' },
  { name: 'AUTH_SECRET', kind: 'Secret', source: 'Random 32-byte key generated in Step 3' },
] as const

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

function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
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
      {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
      {copied ? 'Copied' : label}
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
        setError(`GitHub user "${clean}" not found.`)
        return
      }
      if (!response.ok) {
        setError(`GitHub API returned HTTP ${response.status}.`)
        return
      }
      const payload = (await response.json()) as { id?: number; login?: string }
      if (typeof payload.id !== 'number') {
        setError('Could not read numeric user ID from GitHub response.')
        return
      }
      setResult({ id: String(payload.id), login: payload.login || clean })
    } catch {
      setError('Failed to reach api.github.com from this browser.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-3">
      <form onSubmit={event => void handleLookup(event)} className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1 space-y-1.5">
          <Label htmlFor="github-id-lookup-username">GitHub username</Label>
          <Input
            id="github-id-lookup-username"
            placeholder="octocat"
            value={username}
            onChange={event => setUsername(event.target.value)}
          />
        </div>
        <Button type="submit" variant="outline" disabled={loading || !username.trim()}>
          {loading ? <Loader2Icon className="size-4 animate-spin" /> : <SearchIcon className="size-4" />}
          Lookup ID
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
  const [secret, setSecret] = useState('')

  function handleGenerate() {
    setSecret(generateBase64Secret())
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={handleGenerate}>
          <KeyRoundIcon className="size-3.5" />
          {secret ? 'Regenerate AUTH_SECRET' : 'Generate AUTH_SECRET'}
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
  const origin = normalizeOrigin(useBrowserOrigin(fallbackOrigin))
  const homepageUrl = origin || '/'

  return (
    <div className="space-y-6 rounded-2xl border p-5 text-sm">
      <div className="space-y-1">
        <h2 className="font-medium text-foreground">Set up GitHub admin sign-in</h2>
        <p className="text-sm text-muted-foreground">
          Complete these four steps on this page to configure GitHub OAuth and enable <code>/admin</code> sign-in.
        </p>
      </div>

      <section className="space-y-3 border-t pt-4">
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">1. Create a GitHub OAuth App</p>
          <p className="text-sm text-muted-foreground">
            Open{' '}
            <a
              href="https://github.com/settings/applications/new"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4"
            >
              GitHub → New OAuth App
              <ExternalLinkIcon className="size-3.5" />
            </a>
            , enter any <strong className="font-medium text-foreground">Application name</strong> (such as{' '}
            <code className="text-foreground">Nimora</code>), and paste the two URLs below:
          </p>
        </div>

        <CopyableCodeRow label="Homepage URL" value={homepageUrl} />
        <CopyableCodeRow
          label="Authorization callback URL"
          value={origin ? `${origin}/api/auth/callback/github` : '/api/auth/callback/github'}
        />

        <p className="text-sm text-muted-foreground">
          Click <strong className="font-medium text-foreground">Register application</strong>, copy the{' '}
          <strong className="font-medium text-foreground">Client ID</strong>, then click{' '}
          <strong className="font-medium text-foreground">Generate a new client secret</strong> and copy the secret
          before leaving the page (GitHub only displays the full secret once).
        </p>
      </section>

      <section className="space-y-2.5 border-t pt-4">
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">2. Find your numeric ADMIN_GITHUB_ID</p>
          <p className="text-sm text-muted-foreground">
            Only this single GitHub account is allowed to manage this site. Look up your numeric user ID by username
            below (do not use your username or Client ID).
          </p>
        </div>
        <GitHubIdLookup />
      </section>

      <section className="space-y-2.5 border-t pt-4">
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">3. Generate AUTH_SECRET</p>
          <p className="text-sm text-muted-foreground">
            Signs admin sessions and encrypts S3/R2 and AI provider keys saved in PostgreSQL. Generate once and keep it
            unchanged across redeploys.
          </p>
        </div>
        <AuthSecretGenerator />
      </section>

      <section className="space-y-3 border-t pt-4 text-sm text-muted-foreground">
        <div className="space-y-1">
          <p className="font-medium text-foreground">4. Save these 4 environment variables and restart</p>
          <p>
            Add the 4 variables below to your deployment environment variables or <code className="text-foreground">.env</code>{' '}
            file, then redeploy or restart the app and refresh this page to sign in.
          </p>
        </div>

        <ul className="space-y-2">
          {REQUIRED_ENV_VARIABLES.map(variable => (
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
              <CopyButton value={variable.name} label="Copy name" />
            </li>
          ))}
        </ul>

        <p>
          Storage (S3 / Cloudflare R2) and AI provider keys are configured inside{' '}
          <code className="text-foreground">/admin/settings</code> after signing in—no extra environment variables are
          needed.
        </p>
      </section>
    </div>
  )
}
