'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { DownloadIcon, ExternalLinkIcon, EyeIcon, EyeOffIcon, HistoryIcon, Trash2Icon } from 'lucide-react'
import { AnimatedBackground } from '@/components/motion/animated-background'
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
import { useActionFeedback } from '@/hooks/useActionFeedback'
import { formatDate, useI18n, type Locale } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { formatShortVersionId, type PostSummary, type PostVisibility } from '../model'
import { deletePostAction, setPostVisibilityAction } from '../server/actions/lifecycle'

type PendingDelete = { id: string; title: string }

/** 后台文章列表：展示单一版本、公开/私有可见性、保留版本数量，并支持原地切换可见性。 */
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
  const [visibilityOverrides, setVisibilityOverrides] = useState<Record<string, PostVisibility>>({})
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const { notify } = useActionFeedback()

  const items = useMemo(
    () =>
      posts
        .filter(item => !deletedIds.has(item.id))
        .map(item => ({
          ...item,
          visibility: visibilityOverrides[item.id] ?? item.visibility,
        })),
    [deletedIds, posts, visibilityOverrides],
  )

  async function handleToggleVisibility(post: PostSummary) {
    if (busyId) return
    const next: PostVisibility = post.visibility === 'public' ? 'private' : 'public'
    setBusyId(post.id)
    try {
      const result = await setPostVisibilityAction(post.id, next)
      if (result.status !== 'success') {
        notify({ status: 'error', message: result.message })
        return
      }
      setVisibilityOverrides(prev => ({ ...prev, [post.id]: result.visibility }))
      notify({
        status: 'success',
        message: result.visibility === 'public' ? t.posts.visibilityUpdatedPublic : t.posts.visibilityUpdatedPrivate,
      })
      router.refresh()
    } catch {
      notify({ status: 'error', message: t.common.operationFailed })
    } finally {
      setBusyId(null)
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDelete || busyId) return
    setBusyId(pendingDelete.id)
    try {
      const result = await deletePostAction(pendingDelete.id)
      if (result.status !== 'success') {
        notify({ status: 'error', message: result.message })
        return
      }
      setDeletedIds(prev => new Set(prev).add(pendingDelete.id))
      setPendingDelete(null)
      notify({ status: 'success', message: t.posts.deleteSuccess })
      router.refresh()
    } catch {
      notify({ status: 'error', message: t.common.operationFailed })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-4">
      <ul aria-label={t.admin.posts} className="divide-y divide-border border-y">
        <AnimatedBackground
          enableHover
          fullWidth
          className="h-full w-full rounded-2xl bg-accent"
          transition={{ type: 'spring', bounce: 0, duration: 0.2 }}
        >
          {items.map(post => {
            const targetHref = routes.admin.post(post.id)
            const isBusy = busyId === post.id
            const isPublic = post.visibility === 'public'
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
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-medium text-foreground">
                          <Link
                            href={targetHref}
                            className="outline-none after:absolute after:inset-0 after:rounded-2xl after:content-['']"
                          >
                            {post.title}
                          </Link>
                        </h2>
                        <Badge variant={isPublic ? 'secondary' : 'outline'} className="relative z-10 font-normal">
                          {isPublic ? t.posts.visibilityPublic : t.posts.visibilityPrivate}
                        </Badge>
                      </div>
                      {post.excerpt && (
                        <p className="text-sm text-muted-foreground">{post.excerpt}</p>
                      )}
                      <p className="font-mono text-xs break-all text-muted-foreground">
                        /blog/{post.id} · {formatShortVersionId(post.currentVersionId)}
                      </p>
                    </div>
                    <div className="col-span-full flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-muted-foreground md:col-span-4 md:flex-col md:items-end md:text-right">
                      {post.date && <time dateTime={post.date}>{formatDate(post.date, locale)}</time>}
                      <span className="text-xs">{t.posts.versionCountSummary(post.versionCount)}</span>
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
                        {isPublic && (
                          <Button asChild variant="quiet" size="text" className="relative z-10">
                            <Link href={routes.post(post.id)}>
                              <span>{t.posts.viewPublished}</span>
                              <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
                            </Link>
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="quiet"
                          size="text"
                          disabled={isBusy}
                          onClick={() => void handleToggleVisibility(post)}
                          className="relative z-10"
                        >
                          {isPublic ? <EyeOffIcon className="size-3.5" aria-hidden="true" /> : <EyeIcon className="size-3.5" aria-hidden="true" />}
                          <span>{isPublic ? t.posts.makePrivateBtn : t.posts.makePublicBtn}</span>
                        </Button>
                        <Button
                          type="button"
                          variant="quiet"
                          size="text"
                          disabled={isBusy}
                          onClick={() => setPendingDelete({ id: post.id, title: post.title })}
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
        open={pendingDelete !== null}
        onOpenChange={open => {
          if (!open && !busyId) setPendingDelete(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.posts.deletePostConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete ? t.posts.deletePostConfirmBody(pendingDelete.title) : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyId !== null}>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busyId !== null}
              onClick={event => {
                event.preventDefault()
                void handleConfirmDelete()
              }}
            >
              {busyId ? t.posts.deletingPostBtn : t.posts.deletePostBtn}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
