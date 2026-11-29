'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CheckCircle2Icon, HardDriveIcon, Loader2Icon, PlugZapIcon, SaveIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/primitives/field'
import { routes } from '@/lib/routes'
import { useI18n } from '@/lib/i18n'
import type { MediaStorageMode, MediaStorageSettingsView } from '../model'
import {
  saveMediaStorageSettingsAction,
  testMediaStorageConnectionAction,
} from '../server/actions/storage'

export function StorageSettingsForm({ initial }: { initial: MediaStorageSettingsView }) {
  const router = useRouter()
  const { formatDateTime } = useI18n()
  const [settings, setSettings] = useState<MediaStorageSettingsView>(initial)
  const [mode, setMode] = useState<MediaStorageMode>(initial.mode)
  const [bucket, setBucket] = useState(initial.bucket)
  const [region, setRegion] = useState(initial.region)
  const [endpoint, setEndpoint] = useState(initial.endpoint)
  const [accessKeyId, setAccessKeyId] = useState(initial.accessKeyId)
  const [secretAccessKey, setSecretAccessKey] = useState('')
  const [keyPrefix, setKeyPrefix] = useState(initial.keyPrefix)
  const [forcePathStyle, setForcePathStyle] = useState(initial.forcePathStyle)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [feedback, setFeedback] = useState<{
    status: 'success' | 'error'
    message: string
    signInRequired?: boolean
  } | null>(null)

  const inputPayload = {
    mode,
    bucket: bucket.trim(),
    region: region.trim() || 'auto',
    endpoint: endpoint.trim(),
    accessKeyId: accessKeyId.trim(),
    ...(secretAccessKey.trim() ? { secretAccessKey: secretAccessKey.trim() } : {}),
    keyPrefix: keyPrefix.trim() || 'media',
    forcePathStyle,
  }

  async function handleTest() {
    setTesting(true)
    setFeedback(null)
    try {
      const result = await testMediaStorageConnectionAction(inputPayload)
      setFeedback({
        status: result.ok ? 'success' : 'error',
        message: result.message,
        signInRequired: result.signInRequired,
      })
    } finally {
      setTesting(false)
    }
  }

  async function handleSave() {
    setSaving(true)
    setFeedback(null)
    try {
      const result = await saveMediaStorageSettingsAction(inputPayload)
      if (result.status === 'error') {
        setFeedback({
          status: 'error',
          message: result.message,
          signInRequired: result.signInRequired,
        })
        return
      }
      setSettings(result.settings)
      setSecretAccessKey('')
      setFeedback({
        status: 'success',
        message:
          result.settings.mode === 's3'
            ? 'S3 / R2 storage settings saved.'
            : 'Switched to local disk storage.',
      })
      router.refresh()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-muted/30 px-5 py-3.5 text-sm">
        <div className="flex items-center gap-2 font-medium text-foreground">
          <HardDriveIcon className="size-4" />
          <span>
            Active backend:{' '}
            {settings.activeMode === 's3'
              ? `S3 / R2 (${settings.bucket})`
              : settings.activeMode === 'local'
                ? 'Local disk'
                : 'Not configured'}
          </span>
        </div>
        {settings.updatedAt && (
          <span className="text-sm text-muted-foreground">
            Updated {formatDateTime(settings.updatedAt)}
          </span>
        )}
      </div>

      {!settings.encryptionReady && (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          AUTH_SECRET is not configured, so object storage credentials cannot be saved.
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

      <section className="space-y-5 rounded-2xl border p-5">
        <div className="space-y-2">
          <Label>Storage backend</Label>
          <div className="flex flex-wrap gap-2">
            {settings.hasPersistentDisk && (
              <Button
                type="button"
                variant={mode === 'local' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setMode('local')}
              >
                Local disk (.data/media)
              </Button>
            )}
            <Button
              type="button"
              variant={mode === 's3' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setMode('s3')}
            >
              S3 / Cloudflare R2
            </Button>
          </div>
          {!settings.hasPersistentDisk && (
            <p className="text-xs text-muted-foreground">
              Serverless deployment requires S3-compatible object storage.
            </p>
          )}
        </div>

        {mode === 's3' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="storage-bucket">Bucket</Label>
              <Input
                id="storage-bucket"
                placeholder="Bucket name"
                value={bucket}
                onChange={event => setBucket(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="storage-region">Region</Label>
              <Input
                id="storage-region"
                placeholder="auto"
                value={region}
                onChange={event => setRegion(event.target.value)}
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="storage-endpoint">Endpoint URL</Label>
              <Input
                id="storage-endpoint"
                placeholder="https://..."
                value={endpoint}
                onChange={event => setEndpoint(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="storage-access-key">Access Key ID</Label>
              <Input
                id="storage-access-key"
                placeholder="Access Key ID"
                value={accessKeyId}
                onChange={event => setAccessKeyId(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="storage-secret-key">Secret Access Key</Label>
              <Input
                id="storage-secret-key"
                type="password"
                autoComplete="new-password"
                placeholder={settings.hasSecretAccessKey ? settings.secretAccessKeyMask : 'Secret Access Key'}
                value={secretAccessKey}
                onChange={event => setSecretAccessKey(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="storage-prefix">Key prefix</Label>
              <Input
                id="storage-prefix"
                placeholder="media"
                value={keyPrefix}
                onChange={event => setKeyPrefix(event.target.value)}
              />
            </div>

            <div className="flex items-end pb-2">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={forcePathStyle}
                  onChange={event => setForcePathStyle(event.target.checked)}
                  className="size-4 accent-primary"
                />
                <span>Force path-style addressing</span>
              </label>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
          <Button
            type="button"
            variant="outline"
            disabled={testing || saving}
            onClick={() => void handleTest()}
          >
            {testing ? <Loader2Icon className="size-4 animate-spin" /> : <PlugZapIcon className="size-4" />}
            {testing ? 'Testing…' : 'Test connection'}
          </Button>
          <Button
            type="button"
            disabled={saving || testing || (mode === 's3' && !settings.encryptionReady)}
            onClick={() => void handleSave()}
          >
            {saving ? <Loader2Icon className="size-4 animate-spin" /> : <SaveIcon className="size-4" />}
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </section>
    </div>
  )
}
