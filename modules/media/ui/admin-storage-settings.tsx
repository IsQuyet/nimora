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
import type { MediaStorageSettingsView } from '../model'
import { StorageSettingsForm } from './admin-storage-settings-form'

export function AdminStorageSettings({ initial }: { initial: MediaStorageSettingsView }) {
  const { t, formatDateTime } = useI18n()
  const [storageSettings, setStorageSettings] = useState<MediaStorageSettingsView>(initial)
  const [storageDialogOpen, setStorageDialogOpen] = useState(false)

  return (
    <>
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
    </>
  )
}
