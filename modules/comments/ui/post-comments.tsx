'use client'

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { usePathname } from 'next/navigation'
import { CheckIcon, EyeOffIcon, MessageSquareIcon, PencilIcon, ReplyIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { routes } from '@/lib/routes'
import { authClient } from '@/modules/auth/client'
import { isAdminViewer, isBlockedViewer, type ViewerSessionShape } from '@/modules/auth/model'
import { AuthButton } from '@/modules/auth/ui/auth-button'
import { COMMENT_MAX_LENGTH, type CommentEntry, type PublicCommentThread } from '../model'
import { splitPlainTextSegments } from '../plain-text'
import {
  createCommentAction,
  deleteCommentAction,
  moderateCommentAction,
  updateOwnCommentAction,
} from '../server/actions/comments'

const dateFormatter = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
})

function CommentPlainText({ body }: { body: string }) {
  const segments = splitPlainTextSegments(body)
  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
      {segments.map((segment, index) =>
        segment.kind === 'link' ? (
          <a
            key={`${index}-${segment.href}`}
            href={segment.href}
            target="_blank"
            rel="noopener noreferrer nofollow ugc"
            className="underline underline-offset-4 transition-colors hover:text-muted-foreground"
          >
            {segment.value}
          </a>
        ) : (
          <span key={index}>{segment.value}</span>
        ),
      )}
    </p>
  )
}

function CommentStatusBadge({
  status,
  isAdmin,
}: {
  status: CommentEntry['status']
  isAdmin: boolean
}) {
  if (status === 'published') return null
  if (status === 'hidden') {
    return (
      <span className="rounded border border-destructive/40 bg-destructive/5 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
        Hidden
      </span>
    )
  }
  return (
    <span className="rounded border bg-muted/60 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
      {isAdmin ? 'Pending review' : 'Visible to you & author'}
    </span>
  )
}

function CommentEntryCard({
  entry,
  isReply = false,
  isAdmin,
  canInteract,
  busy,
  editingId,
  editBody,
  onStartEdit,
  onCancelEdit,
  onEditBodyChange,
  onSaveEdit,
  onDelete,
  onModerate,
  onStartReply,
}: {
  entry: CommentEntry
  isReply?: boolean
  isAdmin: boolean
  canInteract: boolean
  busy: boolean
  editingId: string | null
  editBody: string
  onStartEdit: (entry: CommentEntry) => void
  onCancelEdit: () => void
  onEditBodyChange: (value: string) => void
  onSaveEdit: (id: string) => void
  onDelete: (id: string) => void
  onModerate: (id: string, status: CommentEntry['status']) => void
  onStartReply?: (id: string) => void
}) {
  const isEditing = editingId === entry.id
  const canEditOwn = entry.isOwn && entry.status !== 'hidden' && canInteract
  const canDelete = isAdmin || (entry.isOwn && canInteract)

  return (
    <article
      className={
        isReply
          ? 'space-y-2 border-l pl-4 pt-3'
          : 'space-y-2.5 rounded-2xl border bg-background/60 p-4'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-foreground">{entry.author.name}</span>
          {entry.author.isAdmin && (
            <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground">
              Author
            </span>
          )}
          <CommentStatusBadge status={entry.status} isAdmin={isAdmin} />
          <time dateTime={entry.createdAt} className="text-muted-foreground">
            {dateFormatter.format(new Date(entry.createdAt))}
          </time>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {!isReply && onStartReply && canInteract && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => onStartReply(entry.id)}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <ReplyIcon className="size-3.5" />
              Reply
            </Button>
          )}
          {canEditOwn && !isEditing && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => onStartEdit(entry)}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <PencilIcon className="size-3.5" />
              Edit
            </Button>
          )}
          {isAdmin && entry.status !== 'published' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => onModerate(entry.id, 'published')}
              className="h-7 px-2 text-xs"
            >
              <CheckIcon className="size-3.5" />
              Feature
            </Button>
          )}
          {isAdmin && entry.status !== 'hidden' && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => onModerate(entry.id, 'hidden')}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <EyeOffIcon className="size-3.5" />
              Hide
            </Button>
          )}
          {canDelete && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => onDelete(entry.id)}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
            >
              <Trash2Icon className="size-3.5" />
              Delete
            </Button>
          )}
        </div>
      </div>

      {isEditing ? (
        <div className="space-y-2 pt-1">
          <Textarea
            value={editBody}
            maxLength={COMMENT_MAX_LENGTH}
            disabled={busy}
            aria-label="Edit comment"
            onChange={event => onEditBodyChange(event.target.value)}
            className="min-h-20"
          />
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancelEdit}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busy || !editBody.trim()}
              onClick={() => onSaveEdit(entry.id)}
            >
              Save
            </Button>
          </div>
        </div>
      ) : (
        <CommentPlainText body={entry.body} />
      )}
    </article>
  )
}

export function PostComments({
  postId,
  initialThreads = [],
}: {
  postId: string
  initialThreads?: PublicCommentThread[]
}) {
  const pathname = usePathname()
  const session = authClient.useSession()
  const sessionData = session.data as ViewerSessionShape | null | undefined
  const viewerUserId = sessionData?.user?.id ?? null
  const isAdmin = isAdminViewer(sessionData)
  const isBlocked = isBlockedViewer(sessionData)
  const isSignedIn = Boolean(viewerUserId)
  const canInteract = isSignedIn && !isBlocked

  const [threads, setThreads] = useState<PublicCommentThread[]>(initialThreads)
  const [body, setBody] = useState('')
  const [replyParentId, setReplyParentId] = useState<string | null>(null)
  const [replyBody, setReplyBody] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editBody, setEditBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ status: 'success' | 'error'; message: string } | null>(null)
  const hasHydratedViewerRef = useRef(false)

  useEffect(() => {
    if (!viewerUserId && !hasHydratedViewerRef.current) return
    if (viewerUserId) {
      hasHydratedViewerRef.current = true
    } else {
      hasHydratedViewerRef.current = false
    }
    let cancelled = false
    async function syncViewerThreads() {
      try {
        const response = await fetch(`${routes.commentsApi}?postId=${encodeURIComponent(postId)}`, {
          cache: 'no-store',
        })
        if (!response.ok || cancelled) return
        const payload = (await response.json()) as { threads?: PublicCommentThread[] }
        if (!cancelled && Array.isArray(payload.threads)) {
          setThreads(payload.threads)
        }
      } catch {
        // 保持 SSR 已精选列表不变
      }
    }
    void syncViewerThreads()
    return () => {
      cancelled = true
    }
  }, [postId, viewerUserId])

  async function handleSubmitTopLevel() {
    if (busy || !body.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const result = await createCommentAction({ postId, body })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message })
        return
      }
      setThreads(result.threads)
      setBody('')
      if (result.message) {
        setFeedback({ status: 'success', message: result.message })
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleSubmitReply(parentId: string) {
    if (busy || !replyBody.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const result = await createCommentAction({ postId, parentId, body: replyBody })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message })
        return
      }
      setThreads(result.threads)
      setReplyParentId(null)
      setReplyBody('')
      if (result.message) {
        setFeedback({ status: 'success', message: result.message })
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveEdit(id: string) {
    if (busy || !editBody.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const result = await updateOwnCommentAction({ id, postId, body: editBody })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message })
        return
      }
      setThreads(result.threads)
      setEditingId(null)
      setEditBody('')
      if (result.message) {
        setFeedback({ status: 'success', message: result.message })
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(id: string) {
    if (busy) return
    setBusy(true)
    setFeedback(null)
    try {
      const result = await deleteCommentAction({ id, postId })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message })
        return
      }
      setThreads(result.threads)
      if (result.message) {
        setFeedback({ status: 'success', message: result.message })
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleModerate(id: string, status: CommentEntry['status']) {
    if (busy) return
    setBusy(true)
    setFeedback(null)
    try {
      const result = await moderateCommentAction({ id, status, postId })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message })
        return
      }
      setThreads(result.threads)
      if (result.message) {
        setFeedback({ status: 'success', message: result.message })
      }
    } finally {
      setBusy(false)
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>, action: () => void) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      action()
    }
  }

  const totalCount = threads.reduce((sum, thread) => sum + 1 + thread.replies.length, 0)

  return (
    <section aria-label="Comments" className="mt-16 max-w-160 space-y-6 border-t pt-10">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquareIcon className="size-4 text-muted-foreground" />
          <h2 className="text-lg font-medium">Comments</h2>
          {totalCount > 0 && (
            <span className="text-xs text-muted-foreground">({totalCount})</span>
          )}
        </div>
      </div>

      {feedback && (
        <p
          role={feedback.status === 'error' ? 'alert' : 'status'}
          className={
            feedback.status === 'error'
              ? 'rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-xs text-destructive'
              : 'rounded-xl border bg-muted/40 px-4 py-3 text-xs text-foreground'
          }
        >
          {feedback.message}
        </p>
      )}

      {!isSignedIn ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-muted/30 p-4">
          <p className="text-xs text-muted-foreground">
            Sign in with GitHub to leave a comment. New comments are visible to you and the author right away, and appear publicly once curated.
          </p>
          <AuthButton
            action="sign-in"
            callbackURL={pathname}
            errorCallbackURL={pathname}
            label="Sign in with GitHub"
          />
        </div>
      ) : isBlocked ? (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-xs text-destructive">
          Your account has been restricted from posting comments.
        </p>
      ) : (
        <div className="space-y-3 rounded-2xl border bg-muted/20 p-4">
          <label htmlFor="new-comment-body" className="sr-only">
            Write a comment
          </label>
          <Textarea
            id="new-comment-body"
            placeholder="Write a comment in plain text…"
            value={body}
            maxLength={COMMENT_MAX_LENGTH}
            disabled={busy}
            onChange={event => setBody(event.target.value)}
            onKeyDown={event => handleComposerKeyDown(event, () => void handleSubmitTopLevel())}
            className="min-h-24 bg-background"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {isAdmin
                ? 'Published immediately as author · Ctrl/Cmd+Enter to post'
                : 'Plain text only · visible to you & author immediately · curated to public'}
            </span>
            <div className="flex items-center gap-3">
              <span>
                {body.trim().length}/{COMMENT_MAX_LENGTH}
              </span>
              <Button
                type="button"
                size="sm"
                disabled={busy || !body.trim()}
                onClick={() => void handleSubmitTopLevel()}
              >
                Post comment
              </Button>
            </div>
          </div>
        </div>
      )}

      {threads.length > 0 ? (
        <div className="space-y-4">
          {threads.map(thread => (
            <div key={thread.id} className="space-y-3">
              <CommentEntryCard
                entry={thread}
                isAdmin={isAdmin}
                canInteract={canInteract}
                busy={busy}
                editingId={editingId}
                editBody={editBody}
                onStartEdit={item => {
                  setEditingId(item.id)
                  setEditBody(item.body)
                }}
                onCancelEdit={() => {
                  setEditingId(null)
                  setEditBody('')
                }}
                onEditBodyChange={setEditBody}
                onSaveEdit={id => void handleSaveEdit(id)}
                onDelete={id => void handleDelete(id)}
                onModerate={(id, status) => void handleModerate(id, status)}
                onStartReply={id => {
                  setReplyParentId(current => (current === id ? null : id))
                  setReplyBody('')
                }}
              />

              {replyParentId === thread.id && canInteract && (
                <div className="ml-6 space-y-2 rounded-xl border bg-muted/20 p-3">
                  <Textarea
                    value={replyBody}
                    maxLength={COMMENT_MAX_LENGTH}
                    disabled={busy}
                    placeholder={`Reply to ${thread.author.name}…`}
                    aria-label={`Reply to ${thread.author.name}`}
                    onChange={event => setReplyBody(event.target.value)}
                    onKeyDown={event =>
                      handleComposerKeyDown(event, () => void handleSubmitReply(thread.id))
                    }
                    className="min-h-20 bg-background"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        setReplyParentId(null)
                        setReplyBody('')
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy || !replyBody.trim()}
                      onClick={() => void handleSubmitReply(thread.id)}
                    >
                      Send reply
                    </Button>
                  </div>
                </div>
              )}

              {thread.replies.length > 0 && (
                <div className="ml-6 space-y-2">
                  {thread.replies.map(reply => (
                    <CommentEntryCard
                      key={reply.id}
                      entry={reply}
                      isReply
                      isAdmin={isAdmin}
                      canInteract={canInteract}
                      busy={busy}
                      editingId={editingId}
                      editBody={editBody}
                      onStartEdit={item => {
                        setEditingId(item.id)
                        setEditBody(item.body)
                      }}
                      onCancelEdit={() => {
                        setEditingId(null)
                        setEditBody('')
                      }}
                      onEditBodyChange={setEditBody}
                      onSaveEdit={id => void handleSaveEdit(id)}
                      onDelete={id => void handleDelete(id)}
                      onModerate={(id, status) => void handleModerate(id, status)}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          No curated comments yet.
        </p>
      )}
    </section>
  )
}
