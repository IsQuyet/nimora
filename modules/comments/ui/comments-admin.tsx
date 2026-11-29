'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CheckIcon, EyeOffIcon, RotateCcwIcon, ShieldBanIcon, ShieldCheckIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { routes } from '@/lib/routes'
import { setUserControlStatusAction } from '@/modules/auth/server/actions/users'
import type { AdminCommentItem, CommentStatus } from '../model'
import {
  adminDeleteCommentListAction,
  adminModerateCommentListAction,
} from '../server/actions/comments'

type FilterTab = 'all' | CommentStatus

const dateFormatter = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
})

export function CommentsAdmin({ initialItems }: { initialItems: AdminCommentItem[] }) {
  const router = useRouter()
  const [items, setItems] = useState<AdminCommentItem[]>(initialItems)
  const [filter, setFilter] = useState<FilterTab>(() =>
    initialItems.some(item => item.status === 'pending') ? 'pending' : 'all',
  )
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ status: 'success' | 'error'; message: string } | null>(null)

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
    } finally {
      setBusyKey(null)
    }
  }

  async function handleDelete(id: string) {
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
    } finally {
      setBusyKey(null)
    }
  }

  async function handleToggleUserBlock(item: AdminCommentItem) {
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
        message: nextStatus === 'blocked' ? `已限制用户 ${item.author.name}。` : `已解除用户 ${item.author.name} 限制。`,
      })
      router.refresh()
    } finally {
      setBusyKey(null)
    }
  }

  const tabs: Array<{ key: FilterTab; label: string }> = [
    { key: 'pending', label: `Pending (${counts.pending})` },
    { key: 'published', label: `Published (${counts.published})` },
    { key: 'hidden', label: `Hidden (${counts.hidden})` },
    { key: 'all', label: `All (${counts.all})` },
  ]

  return (
    <div className="space-y-6">
      {feedback && (
        <p
          role={feedback.status === 'error' ? 'alert' : 'status'}
          className={
            feedback.status === 'error'
              ? 'rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive'
              : 'rounded-xl border bg-muted/40 px-4 py-3 text-sm text-foreground'
          }
        >
          {feedback.message}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {tabs.map(tab => (
          <Button
            key={tab.key}
            type="button"
            size="sm"
            variant={filter === tab.key ? 'default' : 'outline'}
            onClick={() => setFilter(tab.key)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {filteredItems.length > 0 ? (
        <ul className="divide-y rounded-2xl border">
          {filteredItems.map(item => (
            <li key={item.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-medium text-foreground">{item.author.name}</span>
                  {item.author.isAdmin && (
                    <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground">
                      Author
                    </span>
                  )}
                  {item.authorStatus === 'blocked' && (
                    <span className="rounded border border-destructive/40 bg-destructive/5 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                      Blocked
                    </span>
                  )}
                  <span className="rounded bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                    {item.status}
                  </span>
                  {item.parentId && (
                    <span className="text-muted-foreground">Reply</span>
                  )}
                  <time dateTime={item.createdAt} className="text-muted-foreground">
                    {dateFormatter.format(new Date(item.createdAt))}
                  </time>
                </div>

                <Link
                  href={routes.post(item.postId)}
                  className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
                >
                  {item.postTitle || `/blog/${item.postId.slice(0, 8)}`}
                </Link>
              </div>

              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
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
                    <CheckIcon className="size-3.5" />
                    Publish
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
                    <RotateCcwIcon className="size-3.5" />
                    Set pending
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
                    <EyeOffIcon className="size-3.5" />
                    Hide
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busyKey === item.id}
                  onClick={() => void handleDelete(item.id)}
                >
                  <Trash2Icon className="size-3.5" />
                  Delete
                </Button>
                {!item.author.isAdmin && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyKey === `user-${item.author.id}`}
                    onClick={() => void handleToggleUserBlock(item)}
                  >
                    {item.authorStatus === 'blocked' ? (
                      <>
                        <ShieldCheckIcon className="size-3.5" />
                        Unblock user
                      </>
                    ) : (
                      <>
                        <ShieldBanIcon className="size-3.5" />
                        Block user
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
          No comments in this filter.
        </p>
      )}
    </div>
  )
}
