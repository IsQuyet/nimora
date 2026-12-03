'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArchiveRestoreIcon, DownloadIcon, ExternalLinkIcon, HistoryIcon, Trash2Icon } from 'lucide-react'
import { AnimatedBackground } from '@/components/motion/animated-background'
import { Alert, AlertDescription } from '@/components/ui/alert'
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
import { useActionFeedback } from '@/hooks/useActionFeedback'
import { formatDate, useI18n, type Locale } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import type { PostSummary } from '../model'
import { deletePostAction, unpublishPostAction } from '../server/actions/lifecycle'

type PendingLifecycleAction =
  | { kind: 'unpublish'; id: string; title: string }
  | { kind: 'delete'; id: string; title: string }

/** 后台文章列表：整行点击进入编辑页并配滑动高亮，右侧“历史 / 查看已发布 / 撤回 / 删除”保留独立热区。 */
export function AdminPostList({
  posts,
  locale,
}: {
  posts: PostSummary[]
  locale: Locale
}) {
  const router = useRouter()
  const { t } = useI18n()
  const [deletedIds, setDeletedIds] = useState<ReadonlySet<string>>(() => new Set())
  const [unpublishedIds, setUnpublishedIds] = useState<ReadonlySet<string>>(() => new Set())
  const [pendingAction, setPendingAction] = useState<PendingLifecycleAction | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const { feedback, notify, clear, toastOnly } = useActionFeedback()
  const errorMessage = feedback?.status === 'error' ? feedback.message : null

  function reportError(message: string) {
    notify({ status: 'error', message })
  }

  const items = useMemo(
    () =>
      posts
        .filter(item => !deletedIds.has(item.id))
        .map(item => (unpublishedIds.has(item.id) ? { ...item, status: 'draft' as const } : item)),
    [deletedIds, posts, unpublishedIds],
  )

  const statusLabels: Record<PostSummary['status'], string> = {
    draft: t.posts.statusDraft,
    published: t.posts.statusPublished,
    modified: t.posts.statusModified,
  }

  async function handleConfirmLifecycleAction() {
    if (!pendingAction || busyId) return
    const current = pendingAction
    setBusyId(current.id)
    clear()
    try {
      if (current.kind === 'unpublish') {
        const result = await unpublishPostAction(current.id)
        if (result.status !== 'success') {
          reportError(result.message)
          return
        }
        setUnpublishedIds(prev => new Set(prev).add(current.id))
        setPendingAction(null)
        toastOnly({ status: 'success', message: t.posts.unpublishSuccess })
        router.refresh()
        return
      }

      const result = await deletePostAction(current.id)
      if (result.status !== 'success') {
        reportError(result.message)
        return
      }
      setDeletedIds(prev => new Set(prev).add(current.id))
      setPendingAction(null)
      toastOnly({ status: 'success', message: t.posts.deleteSuccess })
      router.refresh()
    } catch {
      reportError(t.common.operationFailed)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-4">
      {errorMessage && (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}
      <ul aria-label={t.admin.posts} className="divide-y divide-border border-y">
        <AnimatedBackground
          enableHover
          fullWidth
          className="h-full w-full rounded-2xl bg-accent"
          transition={{
            type: 'spring',
            bounce: 0,
            duration: 0.2,
          }}
        >
          {items.map(post => {
            const targetHref = routes.admin.post(post.id)
            const isBusy = busyId === post.id
            return (
              <li key={post.id} data-id={post.id} className="-mx-3 rounded-2xl">
                <div
                  onClick={event => {
                    if (!event.currentTarget.contains(event.target as Node)) return
                    if ((event.target as HTMLElement).closest('a, button')) return
                    router.push(targetHref)
                  }}
                  className="relative cursor-pointer select-none px-3 py-5 outline-offset-2 outline-ring has-[h2_a:focus-visible]:rounded-2xl has-[h2_a:focus-visible]:outline-2"
                >
                  <div className="canvas-grid gap-y-2">
                    <div className="col-span-full space-y-1 md:col-span-8">
                      <h2 className="font-medium text-foreground">
                        <Link
                          href={targetHref}
                          className="outline-none after:absolute after:inset-0 after:rounded-2xl after:content-['']"
                        >
                          {post.title}
                        </Link>
                      </h2>
                      {post.description && (
                        <p className="text-sm text-muted-foreground">{post.description}</p>
                      )}
                      <p className="text-xs break-all text-muted-foreground">/blog/{post.id}</p>
                    </div>
                    <div className="col-span-full flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-muted-foreground md:col-span-4 md:flex-col md:items-end md:text-right">
                      <span className={post.status === 'published' ? undefined : 'text-foreground'}>
                        {statusLabels[post.status]}
                      </span>
                      <time dateTime={post.updatedAt}>
                        {t.posts.updatedAt(formatDate(post.updatedAt, locale))}
                      </time>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 md:justify-end">
                        <Button asChild variant="quiet" size="text" className="relative z-10">
                          <Link href={routes.admin.postHistory(post.id)}>
                            <HistoryIcon className="size-3.5" aria-hidden="true" />
                            <span>{t.posts.revisionHistory}</span>
                          </Link>
                        </Button>
                        <Button asChild variant="quiet" size="text" className="relative z-10">
                          <a href={routes.admin.postExport(post.id)} download>
                            <DownloadIcon className="size-3.5" aria-hidden="true" />
                            <span>{t.common.export}</span>
                          </a>
                        </Button>
                        {post.status !== 'draft' && (
                          <Button asChild variant="quiet" size="text" className="relative z-10">
                            <Link href={routes.post(post.id)}>
                              <span>{t.posts.viewPublished}</span>
                              <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
                            </Link>
                          </Button>
                        )}
                        {post.status !== 'draft' && (
                          <Button
                            type="button"
                            variant="quiet"
                            size="text"
                            disabled={isBusy}
                            onClick={() =>
                              setPendingAction({ kind: 'unpublish', id: post.id, title: post.title })
                            }
                            className="relative z-10"
                          >
                            <ArchiveRestoreIcon className="size-3.5" aria-hidden="true" />
                            <span>{t.posts.unpublishBtn}</span>
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="quiet"
                          size="text"
                          disabled={isBusy}
                          onClick={() =>
                            setPendingAction({ kind: 'delete', id: post.id, title: post.title })
                          }
                          className="relative z-10 hover:text-destructive"
                        >
                          <Trash2Icon className="size-3.5" aria-hidden="true" />
                          <span>{t.posts.deletePostBtn}</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </li>
            )
          })}
        </AnimatedBackground>
      </ul>

      <AlertDialog
        open={pendingAction !== null}
        onOpenChange={open => {
          if (!open && !busyId) setPendingAction(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingAction?.kind === 'delete'
                ? t.posts.deletePostConfirmTitle
                : t.posts.unpublishConfirmTitle}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingAction?.kind === 'delete'
                ? t.posts.deletePostConfirmBody(pendingAction.title)
                : pendingAction
                  ? t.posts.unpublishConfirmBody(pendingAction.title)
                  : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyId !== null}>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              variant={pendingAction?.kind === 'delete' ? 'destructive' : 'default'}
              disabled={busyId !== null}
              onClick={event => {
                event.preventDefault()
                void handleConfirmLifecycleAction()
              }}
            >
              {pendingAction?.kind === 'delete'
                ? busyId
                  ? t.posts.deletingPostBtn
                  : t.posts.deletePostBtn
                : busyId
                  ? t.posts.unpublishingBtn
                  : t.posts.unpublishBtn}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
