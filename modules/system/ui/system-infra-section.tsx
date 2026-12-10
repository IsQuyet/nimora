'use client'

import { useState } from 'react'
import { HardDriveIcon, Settings2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import type { CommentWebhookSettingsView } from '@/modules/comments/model'
import { CommentWebhookSettings } from '@/modules/comments/ui/admin-webhook-settings'
import type { MediaStorageSettingsView } from '@/modules/media/model'
import { StorageSettingsForm } from '@/modules/media/ui/admin-storage-settings-form'

export function SystemInfraSection({
  initialStorage,
  initialWebhook,
}: {
  initialStorage?: MediaStorageSettingsView
  initialWebhook?: CommentWebhookSettingsView
}) {
  const { t, formatDateTime } = useI18n()
  const [storageSettings, setStorageSettings] = useState<MediaStorageSettingsView | undefined>(
    initialStorage,
  )
  const [storageDialogOpen, setStorageDialogOpen] = useState(false)

  if (!storageSettings && !initialWebhook) return null

  return (
    <section aria-labelledby="system-infra-heading" className="space-y-6 border-t pt-8">
      <div className="space-y-1">
        <h2 id="system-infra-heading" className="text-lg font-medium">
          {t.systemSecurity.infraHeading}
        </h2>
        <p className="text-sm text-muted-foreground">{t.systemSecurity.infraDesc}</p>
      </div>

      {storageSettings && (
        <Card className="gap-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-medium">
                <HardDriveIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                <span>{t.systemSecurity.storageCardTitle}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                {t.mediaAdmin.storageActiveBackend}{' '}
                {storageSettings.activeMode === 's3'
                  ? `S3 / R2 (${storageSettings.bucket})`
                  : storageSettings.activeMode === 'local'
                    ? t.mediaAdmin.storageLocalDisk
                    : t.mediaAdmin.storageNotConfigured}
                {storageSettings.updatedAt
                  ? ` · ${t.mediaAdmin.storageUpdatedAt(formatDateTime(storageSettings.updatedAt))}`
                  : ''}
              </p>
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setStorageDialogOpen(true)}
            >
              <Settings2Icon />
              {t.systemSecurity.configureStorageBtn}
            </Button>
          </div>
        </Card>
      )}

      {initialWebhook && <CommentWebhookSettings initial={initialWebhook} />}

      {storageSettings && (
        <Dialog open={storageDialogOpen} onOpenChange={setStorageDialogOpen}>
          <DialogContent className="sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{t.systemSecurity.storageDialogTitle}</DialogTitle>
            </DialogHeader>
            <StorageSettingsForm
              initial={storageSettings}
              inDialog
              onSaved={nextSettings => {
                setStorageSettings(nextSettings)
                setStorageDialogOpen(false)
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </section>
  )
}
