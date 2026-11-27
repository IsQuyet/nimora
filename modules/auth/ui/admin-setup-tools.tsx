'use client'

import { useState, useSyncExternalStore } from 'react'
import { CheckIcon, CopyIcon, KeyRoundIcon, Loader2Icon, SearchIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/primitives/field'

const emptySubscribe = () => () => {}

function useBrowserOrigin(fallbackOrigin: string): string {
  return useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => fallbackOrigin,
  )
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
  const origin = useBrowserOrigin(fallbackOrigin)
  const callbackUrl = origin ? `${origin.replace(/\/+$/, '')}/api/auth/callback/github` : '/api/auth/callback/github'

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/40 px-3.5 py-2.5">
      <code className="text-xs break-all text-foreground">{callbackUrl}</code>
      <CopyButton value={callbackUrl} />
    </div>
  )
}

export function AdminOAuthSetupGuide({ fallbackOrigin = '' }: { fallbackOrigin?: string }) {
  return (
    <div className="space-y-5 rounded-2xl border p-5 text-sm">
      <div className="space-y-1">
        <h2 className="font-medium text-foreground">Set up GitHub admin sign-in</h2>
        <p className="text-xs text-muted-foreground">
          Create a GitHub OAuth App, add the 4 environment variables on your host, and redeploy once.
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-foreground">1. Authorization callback URL</p>
        <CallbackUrlBox fallbackOrigin={fallbackOrigin} />
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-foreground">2. Find your numeric ADMIN_GITHUB_ID</p>
        <GitHubIdLookup />
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-foreground">3. Generate AUTH_SECRET (keep constant across deploys)</p>
        <AuthSecretGenerator />
      </div>

      <div className="space-y-1.5 border-t pt-4 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">Required environment variables</p>
        <ul className="list-disc space-y-1 pl-4">
          <li>
            <code className="text-foreground">GITHUB_CLIENT_ID</code> &amp;{' '}
            <code className="text-foreground">GITHUB_CLIENT_SECRET</code> (Secret)
          </li>
          <li>
            <code className="text-foreground">ADMIN_GITHUB_ID</code> (numeric ID from step 2)
          </li>
          <li>
            <code className="text-foreground">AUTH_SECRET</code> (Secret — encrypts saved storage &amp; AI keys in PostgreSQL)
          </li>
        </ul>
      </div>
    </div>
  )
}
