'use client'

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { usePathname } from 'next/navigation'
import { CheckIcon, EyeOffIcon, MessageSquareIcon, PencilIcon, ReplyIcon, SendIcon, Trash2Icon, XIcon } from 'lucide-react'
import { MobileDockButton } from '@/components/layout/mobile-dock'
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
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { MagneticButton } from '@/components/motion/magnetic-button'
import { Textarea } from '@/components/ui/textarea'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { notifyFeedback, type FeedbackNotice } from '@/lib/toast-feedback'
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

function CommentPlainText({
  body,
  replyToAuthorName,
}: {
  body: string
  replyToAuthorName?: string | null
}) {
  const { t } = useI18n()
  const segments = splitPlainTextSegments(body)

  return (
    <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground">
      {replyToAuthorName && (
        <span className="mr-1.5 font-medium text-muted-foreground">
          {t.comments.replyingToBadge(replyToAuthorName)}
        </span>
      )}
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
  const { t } = useI18n()
  if (status === 'published') return null
  if (status === 'hidden') {
    return (
      <Badge variant="outline" className="border-destructive/40 bg-destructive/5 text-destructive">
        {t.comments.statusHidden}
      </Badge>
    )
  }
  return (
    <Badge variant="secondary" className="text-muted-foreground">
      {isAdmin ? t.comments.statusPendingAdmin : t.comments.statusPendingMember}
    </Badge>
  )
}

function CommentEntryCard({
  entry,
  isReply = false,
  isAdmin,
  canInteract,
  busy,
  editingId,
  replyingToId,
  editBody,
  onStartEdit,
  onCancelEdit,
  onEditBodyChange,
  onSaveEdit,
  onRequestDelete,
  onModerate,
  onStartReply,
}: {
  entry: CommentEntry
  isReply?: boolean
  isAdmin: boolean
  canInteract: boolean
  busy: boolean
  editingId: string | null
  replyingToId: string | null
  editBody: string
  onStartEdit: (entry: CommentEntry) => void
  onCancelEdit: () => void
  onEditBodyChange: (value: string) => void
  onSaveEdit: (id: string) => void
  onRequestDelete: (id: string) => void
  onModerate: (id: string, status: CommentEntry['status']) => void
  onStartReply?: (entry: CommentEntry) => void
}) {
  const { t, formatDateTime } = useI18n()
  const editTextareaRef = useRef<HTMLTextAreaElement>(null)
  const isEditing = editingId === entry.id
  const isReplying = replyingToId === entry.id
  const canEditOwn = entry.isOwn && entry.status !== 'hidden' && canInteract
  const canDelete = isAdmin || (entry.isOwn && canInteract)

  useEffect(() => {
    if (isEditing) {
      editTextareaRef.current?.focus()
    }
  }, [isEditing])

  return (
    <article
      className={
        isReply
          ? 'space-y-2.5 border-l pl-3.5 pt-3 sm:pl-4'
          : 'space-y-3 rounded-2xl border bg-background/60 p-4 sm:p-5'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium text-foreground">{entry.author.name}</span>
          {entry.author.isAdmin && (
            <Badge variant="default">{t.comments.authorBadge}</Badge>
          )}
          <CommentStatusBadge status={entry.status} isAdmin={isAdmin} />
          <time dateTime={entry.createdAt} className="text-xs text-muted-foreground sm:text-sm">
            {formatDateTime(entry.createdAt)}
          </time>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {onStartReply && canInteract && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              aria-pressed={isReplying}
              aria-expanded={isReplying}
              onClick={() => onStartReply(entry)}
              className="text-muted-foreground hover:text-foreground"
            >
              <ReplyIcon />
              {t.comments.replyButton}
            </Button>
          )}
          {canEditOwn && !isEditing && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => onStartEdit(entry)}
              className="text-muted-foreground hover:text-foreground"
            >
              <PencilIcon />
              {t.comments.editButton}
            </Button>
          )}
          {isAdmin && entry.status !== 'published' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => onModerate(entry.id, 'published')}
            >
              <CheckIcon />
              {t.comments.featureButton}
            </Button>
          )}
          {isAdmin && entry.status !== 'hidden' && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => onModerate(entry.id, 'hidden')}
              className="text-muted-foreground hover:text-foreground"
            >
              <EyeOffIcon />
              {t.comments.hideButton}
            </Button>
          )}
          {canDelete && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => onRequestDelete(entry.id)}
              className="text-muted-foreground hover:text-destructive"
            >
              <Trash2Icon />
              {t.common.delete}
            </Button>
          )}
        </div>
      </div>

      {isEditing ? (
        <div className="space-y-2.5 pt-1">
          <Textarea
            ref={editTextareaRef}
            value={editBody}
            maxLength={COMMENT_MAX_LENGTH}
            disabled={busy}
            aria-label={t.comments.editLabel}
            onChange={event => onEditBodyChange(event.target.value)}
            className="min-h-24 text-[15px]"
          />
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancelEdit}>
              <XIcon />
              {t.common.cancel}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busy || !editBody.trim()}
              onClick={() => onSaveEdit(entry.id)}
            >
              <CheckIcon />
              {t.common.save}
            </Button>
          </div>
        </div>
      ) : (
        <CommentPlainText body={entry.body} replyToAuthorName={entry.replyToAuthor?.name} />
      )}
    </article>
  )
}

type ReplyTarget = {
  threadId: string
  targetCommentId: string
  authorName: string
}

function usePostCommentsController(
  postId: string,
  initialThreads: PublicCommentThread[] = [],
) {
  const pathname = usePathname()
  const { t } = useI18n()
  const session = authClient.useSession()
  const sessionData = session.data as ViewerSessionShape | null | undefined
  const viewerUserId = sessionData?.user?.id ?? null
  const isAdmin = isAdminViewer(sessionData)
  const isBlocked = isBlockedViewer(sessionData)
  const isSignedIn = Boolean(viewerUserId)
  const canInteract = isSignedIn && !isBlocked

  const [threads, setThreads] = useState<PublicCommentThread[]>(initialThreads)
  const [drawerOpen, setDrawerOpen] = useState(false)

  // OAuth 登录授权跳回时若携带 ?drawer=comments，自动重新展开评论抽屉并清理地址参数
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('drawer') !== 'comments') return
    params.delete('drawer')
    const nextSearch = params.toString()
    const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`
    window.history.replaceState(null, '', cleanUrl)
    const frame = window.requestAnimationFrame(() => setDrawerOpen(true))
    return () => window.cancelAnimationFrame(frame)
  }, [])
  const [body, setBody] = useState('')
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null)
  const [replyBody, setReplyBody] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editBody, setEditBody] = useState('')
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedbackState] = useState<FeedbackNotice | null>(null)

  function setFeedback(next: FeedbackNotice | null) {
    setFeedbackState(next)
    if (next) {
      notifyFeedback(next, { id: 'nimora-post-comments' })
    }
  }
  const hasHydratedViewerRef = useRef(false)
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!viewerUserId && !hasHydratedViewerRef.current) return
    hasHydratedViewerRef.current = Boolean(viewerUserId)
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

  useEffect(() => {
    if (replyTarget) {
      replyTextareaRef.current?.focus()
    }
  }, [replyTarget])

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
    } catch {
      setFeedback({ status: 'error', message: t.common.tryAgain })
    } finally {
      setBusy(false)
    }
  }

  async function handleSubmitReply(target: ReplyTarget) {
    if (busy || !replyBody.trim()) return
    setBusy(true)
    setFeedback(null)
    try {
      const result = await createCommentAction({
        postId,
        parentId: target.targetCommentId,
        body: replyBody,
      })
      if (result.status === 'error') {
        setFeedback({ status: 'error', message: result.message })
        return
      }
      setThreads(result.threads)
      setReplyTarget(null)
      setReplyBody('')
      if (result.message) {
        setFeedback({ status: 'success', message: result.message })
      }
    } catch {
      setFeedback({ status: 'error', message: t.common.tryAgain })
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
    } catch {
      setFeedback({ status: 'error', message: t.common.tryAgain })
    } finally {
      setBusy(false)
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDeleteId || busy) return
    const id = pendingDeleteId
    setPendingDeleteId(null)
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
    } catch {
      setFeedback({ status: 'error', message: t.common.tryAgain })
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
    } catch {
      setFeedback({ status: 'error', message: t.common.tryAgain })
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

  function openReplyBox(entry: CommentEntry) {
    const threadId = entry.parentId ?? entry.id
    setEditingId(null)
    setEditBody('')
    setReplyTarget(current =>
      current?.targetCommentId === entry.id
        ? null
        : { threadId, targetCommentId: entry.id, authorName: entry.author.name },
    )
    setReplyBody('')
  }

  const totalCount = threads.reduce((sum, thread) => sum + 1 + thread.replies.length, 0)

  return {
    pathname,
    isAdmin,
    isBlocked,
    isSignedIn,
    canInteract,
    threads,
    totalCount,
    drawerOpen,
    setDrawerOpen,
    body,
    setBody,
    replyTarget,
    setReplyTarget,
    replyBody,
    setReplyBody,
    editingId,
    setEditingId,
    editBody,
    setEditBody,
    pendingDeleteId,
    setPendingDeleteId,
    busy,
    feedback,
    replyTextareaRef,
    handleSubmitTopLevel,
    handleSubmitReply,
    handleSaveEdit,
    handleConfirmDelete,
    handleModerate,
    handleComposerKeyDown,
    openReplyBox,
  }
}

type PostCommentsController = ReturnType<typeof usePostCommentsController>

const PostCommentsContext = createContext<PostCommentsController | null>(null)

function usePostCommentsContext(): PostCommentsController {
  const ctx = useContext(PostCommentsContext)
  if (!ctx) {
    throw new Error('PostComments triggers/drawer must be used inside <PostCommentsProvider>.')
  }
  return ctx
}

/**
 * 在文章阅读页外层共享评论线程数据、实时条数与右侧评论抽屉开关状态。
 */
export function PostCommentsProvider({
  postId,
  initialThreads = [],
  children,
}: {
  postId: string
  initialThreads?: PublicCommentThread[]
  children: ReactNode
}) {
  const controller = usePostCommentsController(postId, initialThreads)
  return (
    <PostCommentsContext.Provider value={controller}>
      {children}
    </PostCommentsContext.Provider>
  )
}

/** 桌面端右侧阅读辅栏中的「评论 (N)」抽屉入口。 */
export function PostCommentsSidebarTrigger() {
  const { t } = useI18n()
  const { totalCount, setDrawerOpen } = usePostCommentsContext()

  return (
    <Button
      type="button"
      variant="quiet"
      size="text"
      onClick={() => setDrawerOpen(true)}
    >
      <MessageSquareIcon />
      <span>
        {t.comments.heading}
        {totalCount > 0 ? ` (${totalCount})` : ''}
      </span>
    </Button>
  )
}

/** 移动端底部居中悬浮 Dock 中的评论抽屉触发胶囊。 */
export function PostCommentsDockTrigger() {
  const { t } = useI18n()
  const { totalCount, setDrawerOpen } = usePostCommentsContext()

  return (
    <MobileDockButton
      icon={<MessageSquareIcon />}
      label={t.comments.heading}
      badge={totalCount > 0 ? totalCount : undefined}
      onClick={() => setDrawerOpen(true)}
    />
  )
}

/** 正文末尾的轻量级单行讨论入口栏（仅提示数量并提供打开评论抽屉的按钮）。 */
export function PostCommentsSummaryBar() {
  const { t } = useI18n()
  const { totalCount, setDrawerOpen } = usePostCommentsContext()

  return (
    <div className="mt-14 flex max-w-160 flex-wrap items-center justify-between gap-3 border-t border-border pt-6">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <MessageSquareIcon className="size-4 shrink-0" aria-hidden="true" />
        <span>{t.blog.discussionSummary(totalCount)}</span>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setDrawerOpen(true)}
      >
        <MessageSquareIcon />
        <span>{t.blog.openCommentsDrawer}</span>
      </Button>
    </div>
  )
}

function PostCommentsThreadBody({
  controller,
  embedded = false,
}: {
  controller: PostCommentsController
  embedded?: boolean
}) {
  const { t } = useI18n()
  const {
    pathname,
    isAdmin,
    isBlocked,
    isSignedIn,
    canInteract,
    threads,
    totalCount,
    body,
    setBody,
    replyTarget,
    setReplyTarget,
    replyBody,
    setReplyBody,
    editingId,
    setEditingId,
    editBody,
    setEditBody,
    pendingDeleteId,
    setPendingDeleteId,
    busy,
    feedback,
    replyTextareaRef,
    handleSubmitTopLevel,
    handleSubmitReply,
    handleSaveEdit,
    handleConfirmDelete,
    handleModerate,
    handleComposerKeyDown,
    openReplyBox,
  } = controller

  return (
    <section
      aria-label={t.comments.heading}
      className={embedded ? 'space-y-5' : 'mt-16 max-w-160 space-y-6 border-t pt-10'}
    >
      {!embedded && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquareIcon className="size-4 text-muted-foreground" />
            <h2 className="text-lg font-medium">{t.comments.heading}</h2>
            {totalCount > 0 && (
              <span className="text-sm text-muted-foreground">({totalCount})</span>
            )}
          </div>
        </div>
      )}

      {feedback && (
        <Alert
          role={feedback.status === 'error' ? 'alert' : 'status'}
          variant={feedback.status === 'error' ? 'destructive' : 'default'}
        >
          <AlertDescription>{feedback.message}</AlertDescription>
        </Alert>
      )}

      {!isSignedIn ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-muted/30 p-4 sm:p-5">
          <p className="text-sm leading-relaxed text-muted-foreground">
            {t.comments.signInPrompt}
          </p>
          <AuthButton
            action="sign-in"
            callbackURL={`${pathname}?drawer=comments`}
            errorCallbackURL={`${pathname}?drawer=comments`}
            label={t.common.signInWithGithub}
          />
        </div>
      ) : isBlocked ? (
        <Alert variant="destructive">
          <AlertDescription>{t.comments.blockedNotice}</AlertDescription>
        </Alert>
      ) : (
        <div className="space-y-3 rounded-2xl border bg-muted/20 p-4 sm:p-5">
          <label htmlFor="new-comment-body" className="sr-only">
            {t.comments.composerLabel}
          </label>
          <Textarea
            id="new-comment-body"
            placeholder={t.comments.composerPlaceholder}
            value={body}
            maxLength={COMMENT_MAX_LENGTH}
            disabled={busy}
            onChange={event => setBody(event.target.value)}
            onKeyDown={event => handleComposerKeyDown(event, () => void handleSubmitTopLevel())}
            className="min-h-24 bg-background text-[15px] dark:bg-input/30"
          />
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground sm:text-sm">
            <span>{isAdmin ? t.comments.adminComposerHint : t.comments.memberComposerHint}</span>
            <div className="flex items-center gap-3">
              <span>
                {body.trim().length}/{COMMENT_MAX_LENGTH}
              </span>
              <MagneticButton
                type="button"
                size="sm"
                disabled={busy || !body.trim()}
                onClick={() => void handleSubmitTopLevel()}
              >
                <SendIcon />
                {t.comments.postButton}
              </MagneticButton>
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
                replyingToId={replyTarget?.targetCommentId ?? null}
                editBody={editBody}
                onStartEdit={item => {
                  setReplyTarget(null)
                  setEditingId(item.id)
                  setEditBody(item.body)
                }}
                onCancelEdit={() => {
                  setEditingId(null)
                  setEditBody('')
                }}
                onEditBodyChange={setEditBody}
                onSaveEdit={id => void handleSaveEdit(id)}
                onRequestDelete={setPendingDeleteId}
                onModerate={(id, status) => void handleModerate(id, status)}
                onStartReply={openReplyBox}
              />

              {replyTarget && replyTarget.threadId === thread.id && canInteract && (
                <div className="ml-3 space-y-2.5 rounded-xl border bg-muted/20 p-3.5 sm:ml-6">
                  <Textarea
                    ref={replyTextareaRef}
                    value={replyBody}
                    maxLength={COMMENT_MAX_LENGTH}
                    disabled={busy}
                    placeholder={t.comments.replyPlaceholder(replyTarget.authorName)}
                    aria-label={t.comments.replyPlaceholder(replyTarget.authorName)}
                    onChange={event => setReplyBody(event.target.value)}
                    onKeyDown={event =>
                      handleComposerKeyDown(event, () => void handleSubmitReply(replyTarget))
                    }
                    className="min-h-20 bg-background text-[15px] dark:bg-input/30"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        setReplyTarget(null)
                        setReplyBody('')
                      }}
                    >
                      <XIcon />
                      {t.common.cancel}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy || !replyBody.trim()}
                      onClick={() => void handleSubmitReply(replyTarget)}
                    >
                      <SendIcon />
                      {t.comments.sendReplyButton}
                    </Button>
                  </div>
                </div>
              )}

              {thread.replies.length > 0 && (
                <div className="ml-3 space-y-2 sm:ml-6">
                  {thread.replies.map(reply => (
                    <CommentEntryCard
                      key={reply.id}
                      entry={reply}
                      isReply
                      isAdmin={isAdmin}
                      canInteract={canInteract}
                      busy={busy}
                      editingId={editingId}
                      replyingToId={replyTarget?.targetCommentId ?? null}
                      editBody={editBody}
                      onStartEdit={item => {
                        setReplyTarget(null)
                        setEditingId(item.id)
                        setEditBody(item.body)
                      }}
                      onCancelEdit={() => {
                        setEditingId(null)
                        setEditBody('')
                      }}
                      onEditBodyChange={setEditBody}
                      onSaveEdit={id => void handleSaveEdit(id)}
                      onRequestDelete={setPendingDeleteId}
                      onModerate={(id, status) => void handleModerate(id, status)}
                      onStartReply={openReplyBox}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t.comments.empty}</p>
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
    </section>
  )
}

/** 右侧滑出评论区抽屉（承接完整留言与楼中楼讨论，避免超长评论推高正文页脚）。 */
export function PostCommentsDrawer() {
  const { t } = useI18n()
  const controller = usePostCommentsContext()

  return (
    <Sheet open={controller.drawerOpen} onOpenChange={controller.setDrawerOpen}>
      <SheetContent
        side="right"
        aria-describedby={undefined}
        className="w-[min(94vw,30rem)] gap-0 p-0"
      >
        <div className="flex items-center gap-2 border-b border-border px-4 py-3.5 pr-12 sm:px-5">
          <MessageSquareIcon className="size-4 text-muted-foreground" aria-hidden="true" />
          <SheetTitle className="text-sm font-medium">
            {t.comments.heading}
            {controller.totalCount > 0 ? ` (${controller.totalCount})` : ''}
          </SheetTitle>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          <PostCommentsThreadBody controller={controller} embedded />
        </div>
      </SheetContent>
    </Sheet>
  )
}

/** 独立内联渲染的评论区组件（兼容直接挂载场景与单元测试）。 */
export function PostComments({
  postId,
  initialThreads = [],
}: {
  postId: string
  initialThreads?: PublicCommentThread[]
}) {
  const controller = usePostCommentsController(postId, initialThreads)
  return <PostCommentsThreadBody controller={controller} />
}
