'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2Icon, ShieldBanIcon, ShieldCheckIcon, UsersIcon } from 'lucide-react'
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
import type { ManagedUserSummary } from '@/modules/auth/model'
import type { AccessControlPageData } from '../model'
import { setUserControlStatusAction } from '../server/actions/access'

export function AccessControlPanel({ initial }: { initial: AccessControlPageData }) {
  const router = useRouter()
  const { t } = useI18n()
  const { notify: reportFeedback } = useActionFeedback()
  const [users, setUsers] = useState<ManagedUserSummary[]>(initial.users)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [pendingBlockUser, setPendingBlockUser] = useState<ManagedUserSummary | null>(null)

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
            ? t.accessControl.blockedUserFeedback(target.name)
            : t.accessControl.unblockedUserFeedback(target.name),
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
      <section aria-labelledby="access-users-heading" className="space-y-4">
        <div className="space-y-1">
          <h2 id="access-users-heading" className="flex items-center gap-2 text-lg font-medium">
            <UsersIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            <span>{t.accessControl.usersHeading}</span>
          </h2>
          <p className="text-sm text-muted-foreground">{t.accessControl.usersDesc}</p>
        </div>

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
                        {t.accessControl.adminBadge}
                      </Badge>
                    )}
                    {item.status === 'blocked' && (
                      <Badge
                        variant="outline"
                        className="border-destructive/40 bg-destructive/5 font-normal text-destructive"
                      >
                        {t.accessControl.blockedBadge}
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
                    {busyKey === `user-${item.id}` ? (
                      <Loader2Icon className="animate-spin" />
                    ) : item.status === 'blocked' ? (
                      <ShieldCheckIcon />
                    ) : (
                      <ShieldBanIcon />
                    )}
                    {item.status === 'blocked'
                      ? t.accessControl.unblockUserBtn
                      : t.accessControl.blockUserBtn}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <Card className="text-sm text-muted-foreground">{t.accessControl.noUsers}</Card>
        )}
      </section>

      <AlertDialog
        open={pendingBlockUser !== null}
        onOpenChange={open => {
          if (!open) setPendingBlockUser(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingBlockUser ? t.accessControl.blockUserTitle(pendingBlockUser.name) : ''}
            </AlertDialogTitle>
            <AlertDialogDescription>{t.accessControl.blockUserDesc}</AlertDialogDescription>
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
              {t.accessControl.blockUserBtn}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
