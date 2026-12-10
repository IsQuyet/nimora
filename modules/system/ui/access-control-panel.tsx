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
import { Input } from '@/components/ui/input'
import { useActionFeedback } from '@/hooks/useActionFeedback'
import { useI18n } from '@/lib/i18n'
import type { ManagedUserSummary } from '@/modules/auth/model'
import { setUserControlStatusAction } from '@/modules/auth/server/actions/users'
import type { AccessControlPageData } from '../model'
import { blockIpAction, unblockIpAction } from '../server/actions/access'

export function AccessControlPanel({ initial }: { initial: AccessControlPageData }) {
  const router = useRouter()
  const { t, formatDateTime } = useI18n()
  const { notify: reportFeedback } = useActionFeedback()
  const [users, setUsers] = useState<ManagedUserSummary[]>(initial.users)
  const [topPublicIps, setTopPublicIps] = useState(initial.topPublicIps)
  const [blockedIps, setBlockedIps] = useState(initial.blockedIps)
  const [blockIpInput, setBlockIpInput] = useState('')
  const [blockIpReasonInput, setBlockIpReasonInput] = useState('')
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

  async function handleBlockIp(ip: string, reason?: string) {
    const trimmed = ip.trim()
    if (!trimmed) return
    setBusyKey(`block-ip-${trimmed}`)
    try {
      const result = await blockIpAction({ ip: trimmed, reason })
      if (result.status === 'error') {
        reportFeedback({
          status: 'error',
          message: result.message,
          signInRequired: result.signInRequired,
        })
        return
      }
      setUsers(result.data.users)
      setTopPublicIps(result.data.topPublicIps)
      setBlockedIps(result.data.blockedIps)
      setBlockIpInput('')
      setBlockIpReasonInput('')
      reportFeedback({ status: 'success', message: result.message })
      router.refresh()
    } catch {
      reportFeedback({ status: 'error', message: t.common.tryAgain })
    } finally {
      setBusyKey(null)
    }
  }

  async function handleUnblockIp(ip: string) {
    setBusyKey(`unblock-ip-${ip}`)
    try {
      const result = await unblockIpAction(ip)
      if (result.status === 'error') {
        reportFeedback({
          status: 'error',
          message: result.message,
          signInRequired: result.signInRequired,
        })
        return
      }
      setUsers(result.data.users)
      setTopPublicIps(result.data.topPublicIps)
      setBlockedIps(result.data.blockedIps)
      reportFeedback({ status: 'success', message: result.message })
      router.refresh()
    } catch {
      reportFeedback({ status: 'error', message: t.common.tryAgain })
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div className="space-y-10">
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

      <section aria-labelledby="access-top-ips-heading" className="space-y-4 border-t pt-8">
        <h2 id="access-top-ips-heading" className="text-lg font-medium">
          {t.accessControl.topIpsHeading}
        </h2>
        {topPublicIps.length === 0 ? (
          <Card className="text-sm text-muted-foreground">{t.accessControl.noTopIpsYet}</Card>
        ) : (
          <div className="overflow-x-auto rounded-2xl border">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">{t.accessControl.ipColumn}</th>
                  <th className="px-4 py-2.5 font-medium">{t.accessControl.requestsColumn}</th>
                  <th className="px-4 py-2.5 font-medium">{t.accessControl.tokensColumn}</th>
                  <th className="px-4 py-2.5 font-medium">{t.accessControl.lastSeenColumn}</th>
                  <th className="px-4 py-2.5 text-right font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {topPublicIps.map(entry => (
                  <tr key={entry.clientIp}>
                    <td className="px-4 py-2.5 font-mono text-xs">{entry.clientIp}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{entry.requestCount}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {entry.tokenCount.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {formatDateTime(entry.lastSeenAt)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {entry.blocked ? (
                        <Badge variant="outline" className="font-normal text-destructive">
                          {t.accessControl.ipBlockedBadge}
                        </Badge>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busyKey !== null}
                          onClick={() => void handleBlockIp(entry.clientIp, 'High public AI usage')}
                        >
                          <ShieldBanIcon />
                          {t.accessControl.blockIpBtn}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="access-ip-blacklist-heading" className="space-y-4 border-t pt-8">
        <div className="space-y-1">
          <h2 id="access-ip-blacklist-heading" className="text-lg font-medium">
            {t.accessControl.ipBlacklistHeading}
          </h2>
          <p className="text-sm text-muted-foreground">{t.accessControl.ipBlacklistDesc}</p>
        </div>

        <Card className="gap-4 text-sm">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              aria-label={t.accessControl.ipColumn}
              placeholder={t.accessControl.ipBlacklistPlaceholder}
              value={blockIpInput}
              onChange={event => setBlockIpInput(event.target.value)}
            />
            <Input
              aria-label={t.accessControl.ipBlacklistReasonPlaceholder}
              placeholder={t.accessControl.ipBlacklistReasonPlaceholder}
              value={blockIpReasonInput}
              onChange={event => setBlockIpReasonInput(event.target.value)}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!blockIpInput.trim() || busyKey !== null}
              onClick={() => void handleBlockIp(blockIpInput, blockIpReasonInput)}
            >
              {busyKey?.startsWith('block-ip-') ? (
                <Loader2Icon className="animate-spin" />
              ) : (
                <ShieldBanIcon />
              )}
              {t.accessControl.blockIpBtn}
            </Button>
          </div>

          {blockedIps.length === 0 ? (
            <p className="text-muted-foreground">{t.accessControl.noBlockedIps}</p>
          ) : (
            <ul className="divide-y rounded-xl border">
              {blockedIps.map(entry => (
                <li key={entry.ip} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-mono text-xs font-medium">{entry.ip}</p>
                    {entry.reason && <p className="text-xs text-muted-foreground">{entry.reason}</p>}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyKey !== null}
                    onClick={() => void handleUnblockIp(entry.ip)}
                  >
                    {t.accessControl.unblockIpBtn}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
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
