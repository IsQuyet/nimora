'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { KeyRoundIcon, Loader2Icon } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useActionFeedback } from '@/hooks/useActionFeedback'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import type { SystemSecurityData } from '../model'
import { rotateLocalAuthSecretAction } from '../server/actions/security'
import { SystemAiProviders } from './system-ai-providers'
import { SystemInfraSection } from './system-infra-section'

export function SystemSecurityPanel({ initial }: { initial: SystemSecurityData }) {
  const router = useRouter()
  const { t } = useI18n()
  const { notify: reportFeedback } = useActionFeedback()
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [confirmRotateOpen, setConfirmRotateOpen] = useState(false)

  const canRotateLocalFile =
    initial.hasPersistentDisk && initial.authSecretSource === 'file' && initial.encryptionReady

  const sourceLabel =
    initial.authSecretSource === 'file'
      ? t.systemSecurity.secretSourceFile
      : initial.authSecretSource === 'env'
        ? t.systemSecurity.secretSourceEnv
        : t.systemSecurity.secretSourceUnset

  async function handleRotateLocalSecret() {
    setConfirmRotateOpen(false)
    setBusyKey('rotate-local-secret')
    try {
      const result = await rotateLocalAuthSecretAction()
      if (result.status === 'error') {
        reportFeedback({
          status: 'error',
          message: result.message,
          signInRequired: result.signInRequired,
        })
        return
      }
      reportFeedback({ status: 'success', message: result.message })
      router.replace(routes.login)
      router.refresh()
    } catch {
      reportFeedback({ status: 'error', message: t.common.tryAgain })
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div className="space-y-8">
      <Card className="gap-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">{t.systemSecurity.runtimeStatusHeading}</h2>
          <Badge variant="secondary" className="font-normal">
            {initial.deployMode} ({initial.providerLabel})
          </Badge>
        </div>
        <dl className="grid grid-cols-1 gap-3 text-muted-foreground sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs uppercase">{t.systemSecurity.localDiskLabel}</dt>
            <dd className="text-foreground">
              {initial.hasPersistentDisk
                ? t.systemSecurity.localDiskPersistent
                : t.systemSecurity.localDiskEphemeral}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase">{t.systemSecurity.databaseLabel}</dt>
            <dd className="text-foreground">
              {initial.databaseConfigured
                ? t.systemSecurity.databaseConnected
                : t.systemSecurity.databaseMissing}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase">{t.systemSecurity.mediaStorageLabel}</dt>
            <dd className="text-foreground">
              {initial.mediaStorageConfigured
                ? t.systemSecurity.mediaStorageReady
                : t.systemSecurity.mediaStorageUnconfigured}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase">{t.systemSecurity.adminOAuthLabel}</dt>
            <dd className="text-foreground">
              {initial.authConfigured
                ? t.systemSecurity.adminOAuthConfigured
                : t.systemSecurity.adminOAuthDisabled}
            </dd>
          </div>
        </dl>
      </Card>

      <section aria-labelledby="system-security-heading" className="space-y-4">
        <div className="space-y-1">
          <h2 id="system-security-heading" className="flex items-center gap-2 text-lg font-medium">
            <KeyRoundIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            <span>{t.systemSecurity.heading}</span>
          </h2>
          <p className="text-sm text-muted-foreground">{t.systemSecurity.description}</p>
        </div>

        <Card className="gap-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground">{t.systemSecurity.secretSourceLabel}</span>
                <Badge variant="secondary" className="font-normal">
                  {sourceLabel}
                </Badge>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {initial.authSecretSource === 'file'
                  ? t.systemSecurity.secretFileHint
                  : t.systemSecurity.secretEnvHint}
              </p>
            </div>

            {canRotateLocalFile && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busyKey !== null}
                onClick={() => setConfirmRotateOpen(true)}
              >
                {busyKey === 'rotate-local-secret' ? (
                  <Loader2Icon className="animate-spin" aria-hidden="true" />
                ) : (
                  <KeyRoundIcon aria-hidden="true" />
                )}
                {busyKey === 'rotate-local-secret'
                  ? t.systemSecurity.rotatingLocalKeyBtn
                  : t.systemSecurity.rotateLocalKeyBtn}
              </Button>
            )}
          </div>
        </Card>
      </section>

      <SystemAiProviders
        encryptionReady={initial.encryptionReady}
        initialProviders={initial.providers ?? []}
        initialModels={initial.models ?? []}
      />

      <SystemInfraSection
        initialStorage={initial.storageSettings}
        initialWebhook={initial.webhookSettings}
      />

      <AlertDialog open={confirmRotateOpen} onOpenChange={setConfirmRotateOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.systemSecurity.rotateConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.systemSecurity.rotateConfirmDesc}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busyKey !== null}
              onClick={() => void handleRotateLocalSecret()}
            >
              {t.systemSecurity.rotateConfirmAction}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
