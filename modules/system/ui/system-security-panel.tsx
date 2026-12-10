'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { KeyRoundIcon, Loader2Icon, ShieldBanIcon, ShieldCheckIcon } from 'lucide-react'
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
import type { ManagedUserSummary } from '@/modules/auth/model'
import { setUserControlStatusAction } from '@/modules/auth/server/actions/users'
import type { SystemSecurityData } from '../model'
import { rotateLocalAuthSecretAction } from '../server/actions/security'

export function SystemSecurityPanel({ initial }: { initial: SystemSecurityData }) {
  const router = useRouter()
  const { t } = useI18n()
  const { notify: reportFeedback } = useActionFeedback()
  const [users, setUsers] = useState<ManagedUserSummary[]>(initial.users ?? [])
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [confirmRotateOpen, setConfirmRotateOpen] = useState(false)
  const [pendingBlockUser, setPendingBlockUser] = useState<ManagedUserSummary | null>(null)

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

  async function handleToggleUserBlock(target: ManagedUserSummary) {
    setBusyKey(`user-${target.id}`)
    try {
      const nextStatus = target.status === 'blocked' ? 'active' : 'blocked'
      const result = await setUserControlStatusAction({
        userId: target.id,
        status: nextStatus,
      })
      if (result.status === 'error') {
        reportFeedback({
          status: 'error',
          message: result.message,
          signInRequired: result.signInRequired,
        })
        return
      }
      setUsers(current => current.map(item => (item.id === result.user.id ? result.user : item)))
      reportFeedback({
        status: 'success',
        message:
          nextStatus === 'blocked'
            ? t.systemSecurity.blockedUserFeedback(target.name)
            : t.systemSecurity.unblockedUserFeedback(target.name),
      })
      router.refresh()
    } catch {
      reportFeedback({ status: 'error', message: t.common.tryAgain })
    } finally {
      setBusyKey(null)
      setPendingBlockUser(null)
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

      <section aria-labelledby="system-security-heading" className="space-y-6">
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

        <div className="space-y-3">
          <h3 className="text-sm font-medium">{t.systemSecurity.signedInUsersHeading}</h3>
          {users.length > 0 ? (
            <ul className="divide-y rounded-2xl border">
              {users.map(item => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-sm"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{item.name}</span>
                      {item.isAdmin && (
                        <Badge variant="default" className="font-normal">
                          {t.systemSecurity.adminBadge}
                        </Badge>
                      )}
                      {item.status === 'blocked' && (
                        <Badge
                          variant="outline"
                          className="border-destructive/40 bg-destructive/5 font-normal text-destructive"
                        >
                          {t.systemSecurity.blockedBadge}
                        </Badge>
                      )}
                    </div>
                    <p className="truncate text-sm text-muted-foreground">
                      {item.githubAccountId ? `GitHub #${item.githubAccountId}` : item.id}
                    </p>
                  </div>

                  {!item.isAdmin && (
                    <Button
                      type="button"
                      size="sm"
                      variant={item.status === 'blocked' ? 'outline' : 'ghost'}
                      disabled={busyKey === `user-${item.id}`}
                      onClick={() =>
                        item.status === 'blocked'
                          ? void handleToggleUserBlock(item)
                          : setPendingBlockUser(item)
                      }
                    >
                      {item.status === 'blocked' ? <ShieldCheckIcon /> : <ShieldBanIcon />}
                      {item.status === 'blocked'
                        ? t.systemSecurity.unblockUserBtn
                        : t.systemSecurity.blockUserBtn}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
              {t.systemSecurity.noSignedInUsers}
            </p>
          )}
        </div>
      </section>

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

      <AlertDialog
        open={pendingBlockUser !== null}
        onOpenChange={open => {
          if (!open) setPendingBlockUser(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingBlockUser ? t.systemSecurity.blockUserTitle(pendingBlockUser.name) : ''}
            </AlertDialogTitle>
            <AlertDialogDescription>{t.systemSecurity.blockUserDesc}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pendingBlockUser === null || busyKey !== null}
              onClick={() => {
                if (pendingBlockUser) {
                  void handleToggleUserBlock(pendingBlockUser)
                }
              }}
            >
              {t.systemSecurity.blockUserBtn}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
