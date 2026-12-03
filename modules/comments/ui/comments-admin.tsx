'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CheckIcon, ClockIcon, EyeOffIcon, ListFilterIcon, RotateCcwIcon, ShieldBanIcon, ShieldCheckIcon, Trash2Icon } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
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
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { notifyFeedback, type FeedbackNotice } from '@/lib/toast-feedback'
import { setUserControlStatusAction } from '@/modules/auth/server/actions/users'
import type { AdminCommentItem, CommentStatus } from '../model'
import {
  adminDeleteCommentListAction,
  adminModerateCommentListAction,
} from '../server/actions/comments'

type FilterTab = 'all' | CommentStatus

export function CommentsAdmin({ initialItems }: { initialItems: AdminCommentItem[] }) {
  const router = useRouter()
  const { t, formatDateTime } = useI18n()
  const [items, setItems] = useState<AdminCommentItem[]>(initialItems)
  const [filter, setFilter] = useState<FilterTab>(() =>
    initialItems.some(item => item.status === 'pending') ? 'pending' : 'all',
  )
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [pendingBlockItem, setPendingBlockItem] = useState<AdminCommentItem | null>(null)
  const [feedback, setFeedbackState] = useState<FeedbackNotice | null>(null)

  function setFeedback(next: FeedbackNotice | null) {
    setFeedbackState(next)
    if (next) {
      notifyFeedback(next, { id: 'nimora-comments-admin' })
    }
  }

  const counts = useMemo(() => {
    const summary: Record<FilterTab, number> = {
      all: items.length,
      pending: 0,
      published: 0,
      hidden: 0,
    }
    for (const item of items) {
      summary[item.status] += 1
    }
    return summary
  }, [items])

  const filteredItems = useMemo(
    () => (filter === 'all' ? items : items.filter(item => item.status === filter)),
    [filter, items],
  )

  async function handleModerate(id: string, status: CommentStatus) {
    setBusyKey(id)
    setFeedback(null)
    try {
      const result = await adminModerateCommentListAction({ id, status })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message })
        return
      }
      setItems(result.items)
      if (result.message) {
        setFeedback({ status: 'success', message: result.message })
      }
      router.refresh()
    } catch {
      setFeedback({ status: 'error', message: t.common.tryAgain })
    } finally {
      setBusyKey(null)
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDeleteId) return
    const id = pendingDeleteId
    setPendingDeleteId(null)
    setBusyKey(id)
    setFeedback(null)
    try {
      const result = await adminDeleteCommentListAction(id)
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message })
        return
      }
      setItems(result.items)
      if (result.message) {
        setFeedback({ status: 'success', message: result.message })
      }
      router.refresh()
    } catch {
      setFeedback({ status: 'error', message: t.common.tryAgain })
    } finally {
      setBusyKey(null)
    }
  }

  async function executeToggleUserBlock(item: AdminCommentItem) {
    setBusyKey(`user-${item.author.id}`)
    setFeedback(null)
    try {
      const nextStatus = item.authorStatus === 'blocked' ? 'active' : 'blocked'
      const result = await setUserControlStatusAction({
        userId: item.author.id,
        status: nextStatus,
      })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message })
        return
      }
      setItems(current =>
        current.map(entry =>
          entry.author.id === item.author.id
            ? { ...entry, authorStatus: result.user.status }
            : entry,
        ),
      )
      setFeedback({
        status: 'success',
        message:
          nextStatus === 'blocked'
            ? t.commentsAdmin.blockedFeedback(item.author.name)
            : t.commentsAdmin.unblockedFeedback(item.author.name),
      })
      router.refresh()
    } catch {
      setFeedback({ status: 'error', message: t.common.tryAgain })
    } finally {
      setBusyKey(null)
    }
  }

  const tabs: Array<{ key: FilterTab; label: string }> = [
    { key: 'pending', label: t.commentsAdmin.filterPending(counts.pending) },
    { key: 'published', label: t.commentsAdmin.filterPublished(counts.published) },
    { key: 'hidden', label: t.commentsAdmin.filterHidden(counts.hidden) },
    { key: 'all', label: t.commentsAdmin.filterAll(counts.all) },
  ]

  return (
    <div className="space-y-6">
      {feedback && (
        <Alert
          role={feedback.status === 'error' ? 'alert' : 'status'}
          variant={feedback.status === 'error' ? 'destructive' : 'default'}
        >
          <AlertDescription>{feedback.message}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label={t.commentsAdmin.title}>
        {tabs.map(tab => {
          const active = filter === tab.key
          const TabIcon =
            tab.key === 'pending'
              ? ClockIcon
              : tab.key === 'published'
                ? CheckIcon
                : tab.key === 'hidden'
                  ? EyeOffIcon
                  : ListFilterIcon
          return (
            <Button
              key={tab.key}
              type="button"
              size="sm"
              variant={active ? 'default' : 'outline'}
              aria-pressed={active}
              onClick={() => setFilter(tab.key)}
            >
              <TabIcon aria-hidden="true" />
              {tab.label}
            </Button>
          )
        })}
      </div>

      {filteredItems.length > 0 ? (
        <ul className="divide-y rounded-2xl border">
          {filteredItems.map(item => (
            <li key={item.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium text-foreground">{item.author.name}</span>
                  {item.author.isAdmin && (
                    <Badge variant="default">{t.comments.authorBadge}</Badge>
                  )}
                  {item.authorStatus === 'blocked' && (
                    <Badge variant="outline" className="border-destructive/40 bg-destructive/5 text-destructive">
                      {t.common.blockedLabel}
                    </Badge>
                  )}
                  <Badge variant="secondary" className="font-normal text-muted-foreground">
                    {item.status}
                  </Badge>
                  {item.parentId && (
                    <span className="text-xs text-muted-foreground">{t.commentsAdmin.replyBadge}</span>
                  )}
                  <time dateTime={item.createdAt} className="text-xs text-muted-foreground sm:text-sm">
                    {formatDateTime(item.createdAt)}
                  </time>
                </div>

                <Link
                  href={routes.post(item.postId)}
                  className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
                >
                  {item.postTitle || `/blog/${item.postId.slice(0, 8)}`}
                </Link>
              </div>

              <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground">
                {item.replyToAuthor && (
                  <span className="mr-1.5 font-medium text-muted-foreground">
                    {t.comments.replyingToBadge(item.replyToAuthor.name)}
                  </span>
                )}
                {item.body}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                {item.status !== 'published' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    disabled={busyKey === item.id}
                    onClick={() => void handleModerate(item.id, 'published')}
                  >
                    <CheckIcon aria-hidden="true" />
                    {t.commentsAdmin.publishButton}
                  </Button>
                )}
                {item.status !== 'pending' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyKey === item.id}
                    onClick={() => void handleModerate(item.id, 'pending')}
                  >
                    <RotateCcwIcon aria-hidden="true" />
                    {t.commentsAdmin.setPendingButton}
                  </Button>
                )}
                {item.status !== 'hidden' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyKey === item.id}
                    onClick={() => void handleModerate(item.id, 'hidden')}
                  >
                    <EyeOffIcon aria-hidden="true" />
                    {t.commentsAdmin.hideButton}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busyKey === item.id}
                  onClick={() => setPendingDeleteId(item.id)}
                >
                  <Trash2Icon aria-hidden="true" />
                  {t.common.delete}
                </Button>
                {!item.author.isAdmin && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyKey === `user-${item.author.id}`}
                    onClick={() => {
                      if (item.authorStatus === 'blocked') {
                        void executeToggleUserBlock(item)
                      } else {
                        setPendingBlockItem(item)
                      }
                    }}
                  >
                    {item.authorStatus === 'blocked' ? (
                      <>
                        <ShieldCheckIcon aria-hidden="true" />
                        {t.commentsAdmin.unblockUserButton}
                      </>
                    ) : (
                      <>
                        <ShieldBanIcon aria-hidden="true" />
                        {t.commentsAdmin.blockUserButton}
                      </>
                    )}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border bg-muted/30 px-4 py-6 text-center text-sm text-muted-foreground">
          {t.commentsAdmin.empty}
        </p>
      )}

      <AlertDialog
        open={Boolean(pendingDeleteId)}
        onOpenChange={open => {
          if (!open) setPendingDeleteId(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.comments.deleteConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.comments.deleteConfirmDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleConfirmDelete()}>
              {t.common.delete}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(pendingBlockItem)}
        onOpenChange={open => {
          if (!open) setPendingBlockItem(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingBlockItem ? t.commentsAdmin.blockConfirmTitle(pendingBlockItem.author.name) : ''}
            </AlertDialogTitle>
            <AlertDialogDescription>{t.commentsAdmin.blockConfirmDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!pendingBlockItem) return
                const target = pendingBlockItem
                setPendingBlockItem(null)
                void executeToggleUserBlock(target)
              }}
            >
              {t.commentsAdmin.blockUserButton}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
