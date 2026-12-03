'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CheckCircle2Icon, CloudIcon, HardDriveIcon, Loader2Icon, PlugZapIcon, SaveIcon } from 'lucide-react'
import { GitHubBrandIcon } from '@/components/icons/brand-icons'
import { MagneticButton } from '@/components/motion/magnetic-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useActionFeedback } from '@/hooks/useActionFeedback'
import { useBeforeUnload } from '@/hooks/useBeforeUnload'
import { routes } from '@/lib/routes'
import { useI18n } from '@/lib/i18n'
import type { MediaStorageMode, MediaStorageSettingsView } from '../model'
import {
  saveMediaStorageSettingsAction,
  testMediaStorageConnectionAction,
} from '../server/actions/storage'

export function StorageSettingsForm({ initial }: { initial: MediaStorageSettingsView }) {
  const router = useRouter()
  const { t, formatDateTime } = useI18n()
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
  const { feedback, notify: reportFeedback, clear: clearFeedback } = useActionFeedback()
  const isDirty =
    mode !== settings.mode ||
    bucket.trim() !== settings.bucket ||
    (region.trim() || 'auto') !== settings.region ||
    endpoint.trim() !== settings.endpoint ||
    accessKeyId.trim() !== settings.accessKeyId ||
    secretAccessKey.trim().length > 0 ||
    (keyPrefix.trim() || 'media') !== settings.keyPrefix ||
    forcePathStyle !== settings.forcePathStyle

  useBeforeUnload(isDirty)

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
    clearFeedback()
    try {
      const result = await testMediaStorageConnectionAction(inputPayload)
      reportFeedback({
        status: result.ok ? 'success' : 'error',
        message: result.message,
        signInRequired: result.signInRequired,
      })
    } catch {
      reportFeedback({
        status: 'error',
        message: t.common.operationFailed,
      })
    } finally {
      setTesting(false)
    }
  }

  async function handleSave() {
    setSaving(true)
    clearFeedback()
    try {
      const result = await saveMediaStorageSettingsAction(inputPayload)
      if (result.status === 'error') {
        reportFeedback({
          status: 'error',
          message: result.message,
          signInRequired: result.signInRequired,
        })
        return
      }
      setSettings(result.settings)
      setSecretAccessKey('')
      reportFeedback({
        status: 'success',
        message:
          result.settings.mode === 's3'
            ? t.mediaAdmin.storageSavedS3
            : t.mediaAdmin.storageSavedLocal,
      })
      router.refresh()
    } catch {
      reportFeedback({
        status: 'error',
        message: t.common.operationFailed,
      })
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
            {t.mediaAdmin.storageActiveBackend}{' '}
            {settings.activeMode === 's3'
              ? `S3 / R2 (${settings.bucket})`
              : settings.activeMode === 'local'
                ? t.mediaAdmin.storageLocalDisk
                : t.mediaAdmin.storageNotConfigured}
          </span>
        </div>
        {settings.updatedAt && (
          <span className="text-sm text-muted-foreground">
            {t.mediaAdmin.storageUpdatedAt(formatDateTime(settings.updatedAt))}
          </span>
        )}
      </div>

      {!settings.encryptionReady && (
        <Alert variant="destructive">
          <AlertDescription>{t.mediaAdmin.storageEncryptionMissing}</AlertDescription>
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
                {t.authUi.signInTitle}
              </Link>
            </Button>
          )}
        </Alert>
      )}

      <section className="space-y-5 rounded-2xl border p-5">
        <div className="space-y-2">
          <Label>{t.mediaAdmin.storageBackendLabel}</Label>
          <div className="flex flex-wrap gap-2">
            {settings.hasPersistentDisk && (
              <Button
                type="button"
                variant={mode === 'local' ? 'default' : 'outline'}
                aria-pressed={mode === 'local'}
                size="sm"
                onClick={() => setMode('local')}
              >
                <HardDriveIcon />
                {t.mediaAdmin.storageLocalDiskOption}
              </Button>
            )}
            <Button
              type="button"
              variant={mode === 's3' ? 'default' : 'outline'}
              aria-pressed={mode === 's3'}
              size="sm"
              onClick={() => setMode('s3')}
            >
              <CloudIcon />
              {t.mediaAdmin.storageS3Option}
            </Button>
          </div>
          {!settings.hasPersistentDisk && (
            <p className="text-xs text-muted-foreground">
              {t.mediaAdmin.storageServerlessHint}
            </p>
          )}
        </div>

        {mode === 's3' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="storage-bucket">{t.mediaAdmin.storageBucketLabel}</Label>
              <Input
                id="storage-bucket"
                placeholder={t.mediaAdmin.storageBucketPlaceholder}
                value={bucket}
                onChange={event => setBucket(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="storage-region">{t.mediaAdmin.storageRegionLabel}</Label>
              <Input
                id="storage-region"
                placeholder="auto"
                value={region}
                onChange={event => setRegion(event.target.value)}
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="storage-endpoint">{t.mediaAdmin.storageEndpointLabel}</Label>
              <Input
                id="storage-endpoint"
                placeholder="https://..."
                value={endpoint}
                onChange={event => setEndpoint(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="storage-access-key">{t.mediaAdmin.storageAccessKeyLabel}</Label>
              <Input
                id="storage-access-key"
                placeholder={t.mediaAdmin.storageAccessKeyLabel}
                value={accessKeyId}
                onChange={event => setAccessKeyId(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="storage-secret-key">{t.mediaAdmin.storageSecretKeyLabel}</Label>
              <Input
                id="storage-secret-key"
                type="password"
                autoComplete="new-password"
                placeholder={settings.hasSecretAccessKey ? settings.secretAccessKeyMask : t.mediaAdmin.storageSecretKeyLabel}
                value={secretAccessKey}
                onChange={event => setSecretAccessKey(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="storage-prefix">{t.mediaAdmin.storageKeyPrefixLabel}</Label>
              <Input
                id="storage-prefix"
                placeholder="media"
                value={keyPrefix}
                onChange={event => setKeyPrefix(event.target.value)}
              />
            </div>

            <div className="flex items-end pb-2">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="storage-force-path-style"
                  checked={forcePathStyle}
                  onCheckedChange={checked => setForcePathStyle(checked === true)}
                />
                <Label htmlFor="storage-force-path-style" className="cursor-pointer font-normal">
                  {t.mediaAdmin.storageForcePathStyle}
                </Label>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
          <MagneticButton
            type="button"
            variant="outline"
            disabled={testing || saving}
            onClick={() => void handleTest()}
          >
            {testing ? <Loader2Icon className="size-4 animate-spin" /> : <PlugZapIcon className="size-4" />}
            {testing ? t.mediaAdmin.storageTesting : t.mediaAdmin.storageTestBtn}
          </MagneticButton>
          <MagneticButton
            type="button"
            disabled={saving || testing || (mode === 's3' && !settings.encryptionReady)}
            onClick={() => void handleSave()}
          >
            {saving ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
            {saving ? t.mediaAdmin.saving : t.mediaAdmin.storageSaveBtn}
          </MagneticButton>
        </div>
      </section>
    </div>
  )
}
