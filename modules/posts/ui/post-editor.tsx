'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Route } from 'next'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronLeftIcon,
  CloudUploadIcon,
  CopyIcon,
  CopyPlusIcon,
  ExternalLinkIcon,
  HistoryIcon,
  Loader2Icon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SaveIcon,
  SendIcon,
  SlidersHorizontalIcon,
} from 'lucide-react'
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { MagneticButton } from '@/components/motion/magnetic-button'
import { MobileDock, MobileDockButton, MobileDockDivider } from '@/components/layout/mobile-dock'
import { Panes } from '@/components/layout/panes'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { useSettled } from '@/hooks/useSettled'
import { formatDate, useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'
import {
  AGENT_DRAFT_SAVED_EVENT,
  publishLiveWritingContext,
  type AgentDraftSavedPayload,
} from '@/lib/writing-context-bridge'
import { extractMarkdownHeadings, type MarkdownHeading } from '@/modules/markdown/headings'
import { extractMermaidBlocks, type MermaidSvgMap } from '@/modules/markdown/mermaid-static'
import { MarkdownEditor, type MarkdownEditorHandle } from '@/modules/markdown/ui/editor'
import { prerenderMermaidBlocks } from '@/modules/markdown/ui/mermaid-prerender'
import { TableOfContents } from '@/modules/markdown/ui/toc'
import { formatMarkdownImage, mediaImageFormats } from '@/modules/media/model'
import { uploadMediaFile } from '@/modules/media/upload-client'
import { isValidCoverImage, samePostContent, type DraftPost, type PostContent } from '../model'
import { inspectDraftOperationAction, readDraftAction, savePostMermaidSvgsAction, writeDraftAction } from '../server/actions/writing'
import type { WritingTransport } from '../writing'
import { PostImageDialog } from './post-image-dialog'
import { PostMetadataDialog } from './post-metadata-dialog'
import { PostVersionsDrawer } from './post-versions-drawer'
import { StickyPostHeader } from './sticky-post-header'
import { useWritingLeaveGuard } from './use-writing-leave-guard'
import { useWritingSession } from './use-writing-session'

export type PostEditorProps = {
  postId: string
  initial: DraftPost | null
  transport?: WritingTransport
  surface?: 'admin' | 'inline'
  publishedAt?: string
  publishedContent?: PostContent | null
  initialMermaidSvgs?: MermaidSvgMap
  showDiffGutter?: boolean
  initialBodyMinHeight?: number
  initialScrollY?: number
  footerSlot?: ReactNode
  onEditorReady?: () => void
  onExitInline?: () => void
}

const transport: WritingTransport = { read: readDraftAction, write: writeDraftAction, inspect: inspectDraftOperationAction }
const LINK_BUTTON = { variant: 'link', size: 'text' } as const

// 目录提取需解析标题结构，连续输入期间防抖延后重算以保持键入流畅。
const HEADINGS_SETTLE_MS = 200

const ALLOWED_IMAGE_MIME = new Set<string>(mediaImageFormats.map(item => item.mediaType))

export function PostEditor({
  postId,
  initial,
  transport: connection = transport,
  surface = 'admin',
  publishedAt,
  publishedContent = null,
  initialMermaidSvgs,
  showDiffGutter = true,
  initialBodyMinHeight = 0,
  initialScrollY,
  footerSlot,
  onEditorReady,
  onExitInline,
}: PostEditorProps) {
  const isInline = surface === 'inline'
  const { locale, t } = useI18n()
  const prefix = useId()
  const router = useRouter()
  const headerRef = useRef<HTMLElement>(null)
  const markdownEditorRef = useRef<MarkdownEditorHandle>(null)
  const lastRefreshedRevisionRef = useRef<number | null>(initial?.revisionId ?? null)
  const pendingMermaidSyncRef = useRef<Promise<void> | null>(null)

  const [pendingDeleteCopySessionId, setPendingDeleteCopySessionId] = useState<string | null>(null)
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false)
  const [metadataDialogOpen, setMetadataDialogOpen] = useState(false)
  const [imageDialogOpen, setImageDialogOpen] = useState(false)
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false)
  const [versionsDrawerOpen, setVersionsDrawerOpen] = useState(false)
  const [copiedMarkdown, setCopiedMarkdown] = useState(false)
  const [editorReady, setEditorReady] = useState(false)
  const [holdBodyMinHeight, setHoldBodyMinHeight] = useState(() => initialBodyMinHeight > 0)
  const [mermaidSvgs, setMermaidSvgs] = useState<MermaidSvgMap | undefined>(initialMermaidSvgs)
  const bodyContainerRef = useRef<HTMLDivElement>(null)

  const { session, snapshot } = useWritingSession({
    postId,
    initial,
    initialContent: isInline && publishedContent ? publishedContent : null,
    transport: connection,
    passiveRecovery: true,
    persistDebounceMs: 250,
  })
  const { content, remote, candidates, feedback, lastConfirmed, pending } = snapshot
  const initialBodyRef = useRef(content.body)

  // 就地编辑切入初期保留阅读态实测最小高度，防止冷启动未缓存 Mermaid/图片异步撑开前页底滚动位被浏览器夹断；
  // 一旦用户修改正文、容器自然达到目标高度或超过保护窗即自动释放。
  useEffect(() => {
    if (!holdBodyMinHeight || initialBodyMinHeight <= 0) return
    if (content.body !== initialBodyRef.current) {
      setHoldBodyMinHeight(false)
      return
    }
    if (!editorReady) return

    const checkHeight = () => {
      const prose = bodyContainerRef.current?.querySelector('.ProseMirror')
      if (prose && prose.getBoundingClientRect().height >= initialBodyMinHeight - 4) {
        setHoldBodyMinHeight(false)
      }
    }
    checkHeight()
    const timer = window.setTimeout(() => setHoldBodyMinHeight(false), 1200)
    if (typeof ResizeObserver === 'undefined') {
      return () => window.clearTimeout(timer)
    }
    const prose = bodyContainerRef.current?.querySelector('.ProseMirror')
    if (!prose) {
      return () => window.clearTimeout(timer)
    }
    const observer = new ResizeObserver(checkHeight)
    observer.observe(prose)
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
    }
  }, [content.body, editorReady, holdBodyMinHeight, initialBodyMinHeight])
  const settledBody = useSettled(content.body, HEADINGS_SETTLE_MS)
  const headings = useMemo<MarkdownHeading[]>(() => {
    if (!settledBody || settledBody.length > 250_000 || !/^#{2,3}[ \t]/m.test(settledBody)) {
      return []
    }
    return extractMarkdownHeadings(settledBody)
  }, [settledBody])

  const navigate = useCallback((href: string) => router.push(href as Route, { scroll: false }), [router])
  const flushBeforeLeave = useCallback(async () => {
    await session.flushLocal()
  }, [session])
  const { pendingNavigation, cancelNavigation, confirmNavigation, leaveDescription } = useWritingLeaveGuard(
    snapshot.shouldWarn,
    navigate,
    flushBeforeLeave,
  )

  useEffect(() => {
    publishLiveWritingContext({
      id: snapshot.postId,
      title: content.title,
      description: content.description,
      body: content.body,
      revisionId: remote?.revisionId ?? null,
    })
  }, [content.body, content.description, content.title, remote?.revisionId, snapshot.postId])

  useEffect(() => () => {
    publishLiveWritingContext(null)
  }, [])

  useEffect(() => {
    if (!isInline || !remote) return
    if (lastRefreshedRevisionRef.current !== remote.revisionId) {
      lastRefreshedRevisionRef.current = remote.revisionId
      router.refresh()
    }
  }, [isInline, remote, router])

  useEffect(() => {
    const check = () => { void session.checkServer() }
    const handleAgentDraftSaved = (event: Event) => {
      const detail = (event as CustomEvent<Partial<AgentDraftSavedPayload>>).detail
      if (detail?.postId === snapshot.postId) {
        void session.checkServer({ acceptIfClean: true })
      }
    }
    window.addEventListener('online', check)
    window.addEventListener(AGENT_DRAFT_SAVED_EVENT, handleAgentDraftSaved)
    return () => {
      window.removeEventListener('online', check)
      window.removeEventListener(AGENT_DRAFT_SAVED_EVENT, handleAgentDraftSaved)
    }
  }, [session, snapshot.postId])

  useEffect(() => {
    if (isInline) return
    const pathname = snapshot.isNew ? routes.admin.newDraft(snapshot.postId) : routes.admin.post(snapshot.postId)
    if (`${location.pathname}${location.search}` !== pathname) router.replace(pathname, { scroll: false })
  }, [isInline, router, snapshot.isNew, snapshot.postId])

  function editContent(patch: Partial<PostContent>) {
    session.edit({ ...content, ...patch })
  }

  function edit(field: 'title' | 'description' | 'body', value: string) {
    editContent({ [field]: value })
  }

  const hasUnpublishedServerDraft = Boolean(
    isInline &&
    publishedContent &&
    remote &&
    !samePostContent(remote, publishedContent) &&
    !samePostContent(remote, content),
  )
  const historyBadgeCount = candidates.length + (hasUnpublishedServerDraft ? 1 : 0)

  async function handleImageFiles(files: File[]) {
    const imageFile = files.find(file => ALLOWED_IMAGE_MIME.has(file.type))
    if (!imageFile) {
      toast.error(t.editor.unsupportedImageType, { id: 'nimora-editor-image-upload' })
      return
    }
    const insertion = markdownEditorRef.current?.prepareImageInsertion() ?? null
    if (!insertion) return

    const toastId = toast.loading(t.editor.uploadingImage, { id: 'nimora-editor-image-upload' })
    try {
      const uploaded = await uploadMediaFile({ id: crypto.randomUUID(), file: imageFile })
      const markdown = formatMarkdownImage(uploaded.id, uploaded.originalName)
      if (!insertion.insert(markdown)) {
        toast.error(t.editor.uploadImageFailed, { id: toastId })
      } else {
        toast.dismiss(toastId)
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : t.editor.uploadImageFailed, {
        id: toastId,
      })
    } finally {
      insertion.release()
    }
  }

  async function handleRequestExitInline() {
    if (!onExitInline) return
    if (!snapshot.manualBusy && snapshot.pending === null && snapshot.localStatus !== 'failed') {
      await session.flushLocal()
      if (pendingMermaidSyncRef.current) {
        await Promise.race([
          pendingMermaidSyncRef.current,
          new Promise<void>(resolve => {
            window.setTimeout(resolve, 4_000)
          }),
        ])
      }
      onExitInline()
      return
    }
    setExitConfirmOpen(true)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const submitter = event.nativeEvent instanceof SubmitEvent ? event.nativeEvent.submitter : null
    session.submit(submitter instanceof HTMLButtonElement && submitter.value === 'publish' ? 'publish' : 'save')
  }

  const decisionBlocked = snapshot.manualBusy || snapshot.recoveryRequired || snapshot.serverStatus === 'conflict'
    || snapshot.serverStatus === 'missing' || snapshot.serverStatus === 'interrupted'
  const blocked = decisionBlocked || pending !== null

  // 桌面与源码编辑器支持 Ctrl/Cmd+S 快捷保存草稿，减少频繁点弹窗的步骤阻力
  useEffect(() => {
    function handleSaveShortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
      if (event.key.toLowerCase() !== 's') return
      event.preventDefault()
      if (!blocked) {
        session.submit('save')
      }
    }
    window.addEventListener('keydown', handleSaveShortcut)
    return () => window.removeEventListener('keydown', handleSaveShortcut)
  }, [blocked, session])

  // 当保存或发布确认且正文含 Mermaid 代码块时，在作者浏览器端预渲染清洗后的亮/暗双版静态 SVG 落库，使公开阅读页 0KB 运行时且 0 CLS。
  // 不在组件卸载时取消进行中的落库任务，并在落库成功后主动刷新路由以防立即退出编辑导致旧缓存残留。
  const lastPrerenderedOperationRef = useRef<string | null>(null)
  useEffect(() => {
    if (!lastConfirmed || lastConfirmed.operationId === lastPrerenderedOperationRef.current) return
    if (extractMermaidBlocks(lastConfirmed.content.body).length === 0) return
    lastPrerenderedOperationRef.current = lastConfirmed.operationId

    const targetPostId = snapshot.postId
    const targetBody = lastConfirmed.content.body
    const syncTask = prerenderMermaidBlocks(targetBody)
      .then(async svgs => {
        if (Object.keys(svgs).length === 0) return
        setMermaidSvgs(prev => ({ ...prev, ...svgs }))
        const result = await savePostMermaidSvgsAction({ postId: targetPostId, svgs })
        if (result.status === 'success') {
          router.refresh()
        }
      })
      .catch(() => {
        // 预渲染失败不影响文章保存与发布，公开页自动走按需兜底渲染。
      })
      .finally(() => {
        if (pendingMermaidSyncRef.current === syncTask) {
          pendingMermaidSyncRef.current = null
        }
      })

    pendingMermaidSyncRef.current = syncTask
  }, [lastConfirmed, router, snapshot.postId])
  const confirmedCurrent = lastConfirmed && samePostContent(content, lastConfirmed.content)
  const confirmedLabel = confirmedCurrent
    ? lastConfirmed.via === 'receipt'
      ? lastConfirmed.intent === 'publish'
        ? t.posts.confirmedReceiptPublish
        : t.posts.confirmedReceiptSave
      : lastConfirmed.intent === 'publish'
        ? t.posts.confirmedPublished
        : t.posts.confirmedSaved
    : null
  const localStatusLabel =
    snapshot.localStatus === 'saved'
      ? t.posts.localSaved
      : snapshot.localStatus === 'saving'
        ? t.posts.localSaving
        : snapshot.localStatus === 'failed'
          ? t.posts.localFailed
          : t.posts.localIdle
  const errorMessage = feedback && (feedback.status === 'error' || feedback.status === 'invalid') ? feedback.message : null
  const serverLabel = {
    idle: t.posts.statusIdle,
    checking: pending ? t.posts.statusCheckingPending : t.posts.statusCheckingServer,
    unsaved: t.posts.statusUnsaved,
    saving: pending?.intent === 'publish' ? t.posts.statusPublishing : t.posts.statusSaving,
    saved: t.posts.statusSaved,
    unconfirmed: t.posts.statusUnconfirmed,
    error: pending ? t.posts.statusErrorPending : t.posts.statusErrorServer,
    invalid: t.posts.statusInvalid,
    conflict: t.posts.statusConflict,
    missing: t.posts.statusMissing,
    interrupted: t.posts.statusInterrupted,
    disposed: t.posts.statusDisposed,
  }[snapshot.serverStatus]

  const displayedDate = content.customPublishedAt ?? publishedAt ?? null
  const showCover = Boolean(content.coverImage && isValidCoverImage(content.coverImage))

  const headerActionControls = (
    <div className="flex shrink-0 items-center gap-1.5">
      <MagneticButton
        type="button"
        size="sm"
        variant="outline"
        aria-pressed={metadataDialogOpen}
        aria-label={t.posts.metadataToggle}
        title={t.posts.metadataToggle}
        onClick={() => setMetadataDialogOpen(true)}
        className="px-2.5"
      >
        <SlidersHorizontalIcon />
        <span>{t.posts.metadataToggle}</span>
      </MagneticButton>
      {isInline && onExitInline && (
        <MagneticButton
          type="button"
          size="sm"
          variant="outline"
          aria-label={t.editor.exitInline}
          title={t.editor.exitInline}
          onClick={() => void handleRequestExitInline()}
          className="px-2.5"
        >
          <ArrowLeftIcon />
          <span>{t.editor.exitInlineShort}</span>
        </MagneticButton>
      )}
    </div>
  )

  async function handleCopyMarkdown() {
    if (!navigator.clipboard?.writeText) return
    try {
      await navigator.clipboard.writeText(content.body)
      setCopiedMarkdown(true)
      toast.success(t.editor.copiedMarkdown, { id: 'nimora-editor-copy-markdown' })
      window.setTimeout(() => setCopiedMarkdown(false), 1800)
    } catch {
      // 忽略无剪贴板权限时的异常
    }
  }

  const sidebarToolbar = (
    <div
      role="toolbar"
      aria-label={t.editor.toolbarLabel}
      className="flex flex-wrap items-center gap-1.5 border-b border-border/70 pb-4"
    >
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        title={t.editor.insertBlock}
        aria-label={t.editor.insertBlock}
        onClick={event => markdownEditorRef.current?.toggleInsertMenu(event.currentTarget)}
      >
        <PlusIcon />
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        aria-label={copiedMarkdown ? t.editor.copiedMarkdown : t.editor.copyMarkdown}
        title={t.editor.copyMarkdown}
        onClick={() => void handleCopyMarkdown()}
        className="px-2.5"
      >
        {copiedMarkdown ? <CheckIcon /> : <CopyIcon />}
        <span className="hidden sm:inline">
          {copiedMarkdown ? t.editor.copiedMarkdown : t.editor.copyMarkdown}
        </span>
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        aria-pressed={versionsDrawerOpen}
        aria-label={t.posts.versionsDrawerBtn}
        title={t.posts.versionsDrawerBtn}
        onClick={() => setVersionsDrawerOpen(true)}
        className="px-2.5"
      >
        <HistoryIcon />
        <span className="sr-only">{t.posts.versionsDrawerBtn}</span>
        {historyBadgeCount > 0 && (
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs font-medium text-foreground">
            {historyBadgeCount}
          </span>
        )}
      </Button>
    </div>
  )

  return (
    <>
      <form id={`${prefix}-form`} aria-label={t.posts.draftFormLabel} method="post" onSubmit={handleSubmit}>
        <Panes
          split="reading"
          side={
            isInline ? (
              headings.length > 0 ? (
                <div className="hidden md:block md:min-h-0 md:overflow-y-auto md:pb-6">
                  <TableOfContents headings={headings} variant="sidebar" />
                </div>
              ) : null
            ) : (
              <>
                {headings.length > 0 && (
                  <div className="hidden md:block md:min-h-0 md:overflow-y-auto md:pb-6">
                    <TableOfContents headings={headings} variant="sidebar" />
                  </div>
                )}
                <div className={headings.length > 0 ? 'shrink-0 space-y-5 md:border-t md:pt-6' : 'shrink-0 space-y-5'}>
                  {sidebarToolbar}
                  <div className="flex flex-wrap items-center gap-2">
                    <MagneticButton
                      type="button"
                      variant="default"
                      disabled={blocked}
                      aria-busy={snapshot.manualBusy}
                      onClick={() => setUploadDialogOpen(true)}
                    >
                      {snapshot.manualBusy ? <Loader2Icon className="animate-spin" /> : <CloudUploadIcon />}
                      {snapshot.manualBusy ? t.editor.uploadingBtn : t.editor.uploadBtn}
                    </MagneticButton>
                  </div>
                  <div className="space-y-3">
                    <div aria-label={t.posts.savingStatusLabel} aria-live="polite" className="space-y-1 text-sm text-muted-foreground">
                      <p>{localStatusLabel}</p>
                      <p>{serverLabel}</p>
                      {confirmedLabel && <p role="status">{confirmedLabel}</p>}
                    </div>
                    {(errorMessage || snapshot.localError) && <p role="alert" className="text-sm text-destructive">{errorMessage}{errorMessage && snapshot.localError ? ' ' : ''}{snapshot.localError}</p>}
                    {snapshot.signInRequired && <a href={routes.admin.login} target="_blank" rel="noopener noreferrer" className="block w-fit text-sm underline underline-offset-4">{t.posts.signInNewTab}</a>}
                    {snapshot.serverStatus === 'error' && !pending && (
                      <Button type="button" {...LINK_BUTTON} className="flex" onClick={() => { void session.checkServer() }}>
                        <RefreshCwIcon />
                        {t.posts.checkServerDraft}
                      </Button>
                    )}
                    {snapshot.localStatus === 'failed' && (
                      <Button type="button" {...LINK_BUTTON} className="flex" onClick={() => { void session.retryLocal() }}>
                        <RotateCcwIcon />
                        {t.posts.retryLocalRecovery}
                      </Button>
                    )}
                  </div>
                </div>
              </>
            )
          }
        >
          <div className={cn('max-w-160', isInline ? 'pb-20' : 'space-y-6')}>
            {!isInline && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button asChild variant="quiet" size="text" className="flex w-fit gap-0.5">
                  <Link href={routes.admin.posts}>
                    <ChevronLeftIcon className="-ml-1" />
                    {t.posts.backToPosts}
                  </Link>
                </Button>
                {publishedContent && (
                  <Button asChild variant="quiet" size="text" className="flex w-fit gap-1">
                    <Link href={routes.post(snapshot.postId)}>
                      {t.posts.viewPublished}
                      <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
                    </Link>
                  </Button>
                )}
              </div>
            )}

            {(errorMessage || snapshot.localError) && (
              <p
                aria-hidden="true"
                className="rounded-lg border border-destructive/40 bg-destructive/5 px-3.5 py-2.5 text-sm text-destructive md:hidden"
              >
                {errorMessage}
                {errorMessage && snapshot.localError ? ' ' : ''}
                {snapshot.localError}
              </p>
            )}

            {(snapshot.serverStatus === 'conflict' || snapshot.serverStatus === 'missing') && (
              <section aria-label={t.posts.conflictSectionLabel} className="space-y-3 rounded-lg border border-border p-4">
                <h2 className="font-medium">{t.posts.conflictTitle}</h2>
                <p className="text-sm">{t.posts.conflictDesc}</p>
                {snapshot.conflict?.current && (
                  <details>
                    <summary className="cursor-pointer text-sm">{t.posts.reviewServerText}</summary>
                    <p className="mt-2">{snapshot.conflict.current.title}</p>
                    <pre className="max-h-64 overflow-auto whitespace-pre-wrap text-xs">{snapshot.conflict.current.body}</pre>
                  </details>
                )}
                <div className="flex flex-wrap gap-2">
                  {snapshot.conflict?.current && (
                    <Button type="button" variant="outline" onClick={() => { void session.useServer() }}>
                      <RotateCcwIcon />
                      {t.posts.useServerDraft}
                    </Button>
                  )}
                  <Button type="button" onClick={() => { void session.forkLocal() }}>
                    <CopyPlusIcon />
                    {t.posts.keepLocalAsNewDraft}
                  </Button>
                  <a href={routes.admin.post(snapshot.postId)} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 text-sm underline underline-offset-4">{t.posts.reviewServerDraftNewTab}</a>
                </div>
              </section>
            )}

            {pending && !snapshot.manualBusy && (
              <section aria-label={t.posts.unconfirmedLabel} className="space-y-3 rounded-lg border border-border p-4">
                <h2 className="font-medium">{pending.intent === 'publish' ? t.posts.unconfirmedPublishTitle : t.posts.unconfirmedSaveTitle}</h2>
                <p className="text-sm">{t.posts.unconfirmedDesc}</p>
                <details>
                  <summary className="cursor-pointer text-sm">{t.posts.reviewSubmittedText}</summary>
                  <p className="mt-2">{pending.content.title}</p>
                  <pre className="max-h-64 overflow-auto whitespace-pre-wrap text-xs">{pending.content.body}</pre>
                </details>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={() => { void session.checkServer() }}>
                    <RefreshCwIcon />
                    {t.posts.checkPreviousOp}
                  </Button>
                  <Button type="button" disabled={decisionBlocked} onClick={() => { void session.retryPending() }}>
                    <RotateCcwIcon />
                    {pending.intent === 'publish' ? t.posts.retryPreviousPublish : t.posts.retryPreviousSave}
                  </Button>
                </div>
              </section>
            )}

            <header ref={headerRef} className="mb-8 space-y-3 border-b border-border/60 pb-6">
              {isInline && (
                <Button asChild variant="quiet" size="text" className="flex w-fit gap-0.5">
                  <Link href={routes.blog}>
                    <ChevronLeftIcon className="-ml-1" aria-hidden="true" />
                    {t.nav.writing}
                  </Link>
                </Button>
              )}
              <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                <div className="flex flex-wrap items-center gap-2">
                  {displayedDate && (
                    <time dateTime={displayedDate}>
                      {formatDate(displayedDate, locale, 'long')}
                    </time>
                  )}
                  {displayedDate && content.category && <span aria-hidden="true">·</span>}
                  {content.category && (
                    <Badge asChild variant="outline" className="cursor-pointer font-normal hover:bg-accent hover:text-accent-foreground">
                      <button
                        type="button"
                        onClick={() => setMetadataDialogOpen(true)}
                      >
                        {content.category}
                      </button>
                    </Badge>
                  )}
                </div>
                {!isInline && headerActionControls}
              </div>

              <h1 className="flow-root text-2xl leading-snug font-medium">
                <button
                  type="button"
                  onClick={() => setMetadataDialogOpen(true)}
                  className={cn(
                    'group relative -mx-2 -my-0.5 block w-fit max-w-[calc(100%+1rem)] cursor-pointer rounded-lg px-2 py-0.5 text-left transition-colors outline-offset-2 outline-ring hover:bg-accent/60 focus-visible:outline-2',
                    !content.title && 'text-muted-foreground',
                  )}
                >
                  <span>{content.title || t.editor.titlePlaceholder}</span>
                  <PencilIcon
                    className="pointer-events-none absolute top-1/2 -right-5 hidden size-3.5 -translate-y-1/2 opacity-0 transition-opacity group-hover:opacity-70 sm:block"
                    aria-hidden="true"
                  />
                </button>
              </h1>

              {content.tags.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {content.tags.map(tag => (
                    <li key={tag}>
                      <Badge asChild variant="secondary" className="cursor-pointer font-normal text-muted-foreground hover:bg-accent hover:text-accent-foreground">
                        <button
                          type="button"
                          onClick={() => setMetadataDialogOpen(true)}
                        >
                          #{tag}
                        </button>
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}

              {content.description && (
                <p className="flow-root">
                  <button
                    type="button"
                    onClick={() => setMetadataDialogOpen(true)}
                    className="-mx-2 -my-1 block w-[calc(100%+1rem)] cursor-pointer rounded-lg px-2 py-1 text-left text-muted-foreground transition-colors outline-offset-2 outline-ring hover:bg-accent/60 hover:text-foreground focus-visible:outline-2"
                  >
                    {content.description}
                  </button>
                </p>
              )}

              {showCover && (
                <button
                  type="button"
                  onClick={() => setMetadataDialogOpen(true)}
                  aria-label={t.posts.coverImageLabel}
                  className="mt-2 block w-full cursor-pointer overflow-hidden rounded-xl border border-border bg-muted text-left transition-all outline-offset-2 outline-ring hover:border-foreground/25 hover:opacity-95 focus-visible:outline-2"
                >
                  <img
                    src={content.coverImage}
                    alt={content.title}
                    className="max-h-96 w-full object-cover"
                  />
                </button>
              )}
            </header>

            <div
              ref={bodyContainerRef}
              style={holdBodyMinHeight && initialBodyMinHeight > 0 ? { minHeight: `${initialBodyMinHeight}px` } : undefined}
            >
              <Label id={`${prefix}-body-label`} htmlFor={`${prefix}-body`} className="sr-only">
                {t.editor.bodyLabel}
              </Label>
              <MarkdownEditor
                key={`editor:${snapshot.postId}`}
                ref={markdownEditorRef}
                id={`${prefix}-body`}
                labelId={`${prefix}-body-label`}
                variant="inline"
                chromeless
                immediatelyRender={isInline}
                mermaidSvgs={mermaidSvgs}
                diffBaseline={publishedContent?.body ?? remote?.body ?? ''}
                showDiffGutter={showDiffGutter}
                onRequestImage={() => setImageDialogOpen(true)}
                onReady={() => {
                  setEditorReady(true)
                  onEditorReady?.()
                  if (!onEditorReady && initialScrollY !== undefined && initialScrollY > 0) {
                    requestAnimationFrame(() => {
                      window.scrollTo({ top: initialScrollY })
                    })
                  }
                }}
                value={content.body}
                onChange={value => edit('body', value)}
                onImageFiles={files => void handleImageFiles(files)}
              />
            </div>

            {footerSlot}
          </div>
        </Panes>
      </form>

      <StickyPostHeader
        title={content.title}
        headings={headings}
        sentinelRef={headerRef}
        actions={isInline ? undefined : headerActionControls}
      />

      <PostMetadataDialog
        open={metadataDialogOpen}
        onOpenChange={setMetadataDialogOpen}
        prefix={prefix}
        value={content}
        onChange={editContent}
      />

      <PostImageDialog
        open={imageDialogOpen}
        onOpenChange={setImageDialogOpen}
        prepareInsertion={() => markdownEditorRef.current?.prepareImageInsertion() ?? null}
      />

      {isInline ? (
        <MobileDock
          label={t.posts.editorDockLabel}
          visibility="all"
          hideOnInputFocus={false}
          hideOnScrollDown={false}
        >
          <div
            role="toolbar"
            aria-label={t.editor.toolbarLabel}
            className="inline-flex items-center gap-0.5"
          >
            <MobileDockButton
              icon={<PlusIcon />}
              label={t.posts.quickInsertBtn}
              responsiveLabel
              onClick={event => markdownEditorRef.current?.toggleInsertMenu(event.currentTarget)}
            />
            <MobileDockButton
              icon={<SlidersHorizontalIcon />}
              label={t.posts.metadataToggle}
              responsiveLabel
              aria-pressed={metadataDialogOpen}
              onClick={() => setMetadataDialogOpen(true)}
            />
            <MobileDockButton
              icon={<HistoryIcon />}
              label={t.posts.versionsDrawerBtn}
              displayLabel={t.posts.openRevisionsDrawer}
              responsiveLabel
              aria-pressed={versionsDrawerOpen}
              badge={historyBadgeCount > 0 ? historyBadgeCount : undefined}
              onClick={() => setVersionsDrawerOpen(true)}
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <MobileDockButton
                  icon={<MoreHorizontalIcon />}
                  label={t.editor.moreActions}
                  iconOnly
                />
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="center" sideOffset={10} className="w-52">
                <DropdownMenuItem onSelect={() => void handleCopyMarkdown()}>
                  {copiedMarkdown ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
                  <span>{copiedMarkdown ? t.editor.copiedMarkdown : t.editor.copyMarkdown}</span>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={routes.admin.post(snapshot.postId)}>
                    <ExternalLinkIcon aria-hidden="true" />
                    <span>{t.editor.openAdminWorkspace}</span>
                  </Link>
                </DropdownMenuItem>
                {(snapshot.signInRequired ||
                  (snapshot.serverStatus === 'error' && !pending) ||
                  snapshot.localStatus === 'failed') && <DropdownMenuSeparator />}
                {snapshot.serverStatus === 'error' && !pending && (
                  <DropdownMenuItem onSelect={() => { void session.checkServer() }}>
                    <RefreshCwIcon aria-hidden="true" />
                    <span>{t.posts.checkServerDraft}</span>
                  </DropdownMenuItem>
                )}
                {snapshot.localStatus === 'failed' && (
                  <DropdownMenuItem onSelect={() => { void session.retryLocal() }}>
                    <RotateCcwIcon aria-hidden="true" />
                    <span>{t.posts.retryLocalRecovery}</span>
                  </DropdownMenuItem>
                )}
                {snapshot.signInRequired && (
                  <DropdownMenuItem asChild>
                    <a href={routes.admin.login} target="_blank" rel="noopener noreferrer">
                      <ExternalLinkIcon aria-hidden="true" />
                      <span>{t.posts.signInNewTab}</span>
                    </a>
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <MobileDockDivider className="hidden md:block" />
          <button
            type="button"
            aria-label={t.posts.savingStatusLabel}
            title={`${localStatusLabel} · ${serverLabel}`}
            onClick={() => setVersionsDrawerOpen(true)}
            className="hidden min-h-9 max-w-44 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground transition-colors outline-offset-2 outline-ring hover:bg-accent hover:text-foreground focus-visible:outline-2 md:inline-flex"
          >
            <span
              aria-hidden="true"
              className={cn(
                'size-1.5 shrink-0 rounded-full',
                errorMessage || snapshot.localError || snapshot.serverStatus === 'conflict' || snapshot.serverStatus === 'missing'
                  ? 'bg-destructive'
                  : snapshot.manualBusy || snapshot.localStatus === 'saving' || snapshot.serverStatus === 'saving'
                    ? 'animate-pulse bg-primary'
                    : confirmedLabel || snapshot.serverStatus === 'saved'
                      ? 'bg-primary'
                      : 'bg-muted-foreground/70',
              )}
            />
            <span role={confirmedLabel ? 'status' : undefined} className="truncate">
              {confirmedLabel ?? (errorMessage || snapshot.localError ? (errorMessage ?? snapshot.localError) : serverLabel)}
            </span>
          </button>
          <MobileDockDivider />
          <MobileDockButton
            type="button"
            tone="primary"
            disabled={blocked}
            aria-busy={snapshot.manualBusy}
            icon={snapshot.manualBusy ? <Loader2Icon className="animate-spin" /> : <CloudUploadIcon />}
            label={snapshot.manualBusy ? t.editor.uploadingBtn : t.editor.uploadBtn}
            onClick={() => setUploadDialogOpen(true)}
          />
          {onExitInline && (
            <MobileDockButton
              icon={<ArrowLeftIcon />}
              label={t.editor.exitInline}
              displayLabel={t.editor.exitInlineShort}
              responsiveLabel
              onClick={() => void handleRequestExitInline()}
            />
          )}
        </MobileDock>
      ) : (
        <MobileDock
          label={t.posts.editorDockLabel}
          hideOnInputFocus={false}
          hideOnScrollDown={false}
        >
          <MobileDockButton
            icon={<PlusIcon />}
            label={t.posts.quickInsertBtn}
            onClick={event => markdownEditorRef.current?.toggleInsertMenu(event.currentTarget)}
          />
          <MobileDockButton
            icon={copiedMarkdown ? <CheckIcon /> : <CopyIcon />}
            label={copiedMarkdown ? t.editor.copiedMarkdown : t.editor.copyMarkdown}
            onClick={() => void handleCopyMarkdown()}
          />
          <MobileDockButton
            icon={<HistoryIcon />}
            label={t.posts.openRevisionsDrawer}
            badge={historyBadgeCount > 0 ? historyBadgeCount : undefined}
            onClick={() => setVersionsDrawerOpen(true)}
          />
          <MobileDockDivider />
          <MobileDockButton
            type="button"
            tone="primary"
            disabled={blocked}
            icon={snapshot.manualBusy ? <Loader2Icon className="animate-spin" /> : <CloudUploadIcon />}
            label={t.posts.quickUploadBtn}
            onClick={() => setUploadDialogOpen(true)}
          />
        </MobileDock>
      )}

      <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t.editor.uploadDialogTitle}</DialogTitle>
            <DialogDescription>{t.editor.uploadDialogDesc}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2.5">
            <Button
              type="button"
              variant="outline"
              disabled={blocked}
              onClick={() => {
                setUploadDialogOpen(false)
                session.submit('save')
              }}
              className="h-auto w-full justify-start gap-3 rounded-xl px-3.5 py-3 text-left"
            >
              <SaveIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 space-y-0.5">
                <div className="font-medium text-foreground">{t.editor.uploadRecordBtn}</div>
                <p className="whitespace-normal text-xs font-normal text-muted-foreground">
                  {t.editor.uploadRecordDesc}
                </p>
              </div>
            </Button>
            <Button
              type="button"
              variant="default"
              disabled={blocked}
              onClick={() => {
                setUploadDialogOpen(false)
                session.submit('publish')
              }}
              className="h-auto w-full justify-start gap-3 rounded-xl px-3.5 py-3 text-left"
            >
              <SendIcon className="size-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 space-y-0.5">
                <div className="font-medium">{t.editor.uploadPublishBtn}</div>
                <p className="whitespace-normal text-xs font-normal opacity-80">
                  {t.editor.uploadPublishDesc}
                </p>
              </div>
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <PostVersionsDrawer
        open={versionsDrawerOpen}
        onOpenChange={setVersionsDrawerOpen}
        postId={snapshot.postId}
        hasRemote={remote !== null}
        currentContent={content}
        serverDraft={remote}
        showServerDraft={hasUnpublishedServerDraft}
        localCopies={candidates}
        onRecoverLocal={copy => { void session.recover(copy) }}
        onDeleteLocal={sessionId => setPendingDeleteCopySessionId(sessionId)}
        onLoadRevision={nextContent => editContent(nextContent)}
      />

      <AlertDialog
        open={pendingNavigation !== null}
        onOpenChange={open => { if (!open) cancelNavigation() }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.posts.leavePageTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {leaveDescription} {t.posts.leavePageTail}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {t.posts.stayOnPage}
            </AlertDialogCancel>
            <AlertDialogAction onClick={confirmNavigation}>
              {t.posts.leavePageAction}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(pendingDeleteCopySessionId)}
        onOpenChange={open => { if (!open) setPendingDeleteCopySessionId(null) }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.posts.deleteLocalCopyTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.posts.deleteLocalCopyDesc}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!pendingDeleteCopySessionId) return
                const targetId = pendingDeleteCopySessionId
                setPendingDeleteCopySessionId(null)
                void session.discardRecovery(targetId)
              }}
            >
              {t.common.delete}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={exitConfirmOpen}
        onOpenChange={open => { if (!open) setExitConfirmOpen(false) }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.posts.leaveInlineTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {leaveDescription} {t.posts.leaveInlineTail}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.posts.keepEditing}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setExitConfirmOpen(false)
                onExitInline?.()
              }}
            >
              {t.posts.discardAndExitInline}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
