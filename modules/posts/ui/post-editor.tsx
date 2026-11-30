'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Route } from 'next'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChevronLeftIcon,
  Code2Icon,
  Columns2Icon,
  CopyPlusIcon,
  DownloadIcon,
  ExternalLinkIcon,
  HistoryIcon,
  ImagePlusIcon,
  Loader2Icon,
  PencilIcon,
  PenLineIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SaveIcon,
  SendIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
  XIcon,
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
import { MagneticButton } from '@/components/motion/magnetic-button'
import { MobileDock, MobileDockButton, MobileDockDivider } from '@/components/layout/mobile-dock'
import { Panes } from '@/components/layout/panes'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/primitives/field'
import { useSettled } from '@/hooks/useSettled'
import { formatDate, useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { publishLiveWritingContext } from '@/lib/writing-context-bridge'
import { extractMarkdownHeadings, type MarkdownHeading } from '@/modules/markdown/headings'
import { MarkdownEditor, type EditorViewMode, type MarkdownEditorHandle } from '@/modules/markdown/ui/editor'
import { TableOfContents, TableOfContentsDrawer } from '@/modules/markdown/ui/toc'
import { formatMarkdownImage, mediaImageFormats } from '@/modules/media/model'
import { uploadMediaFile } from '@/modules/media/upload-client'
import { publishedPostReadSchema } from '../comparison'
import { isValidCoverImage, samePostContent, type DraftPost, type PostContent, type PublishedPost } from '../model'
import { readPublishedPostAction } from '../server/actions/comparison'
import { inspectDraftOperationAction, readDraftAction, writeDraftAction } from '../server/actions/writing'
import type { WritingTransport } from '../writing'
import { PostImageDialog } from './post-image-dialog'
import { PostMetadataDialog } from './post-metadata-dialog'
import { PostVersionsDrawer } from './post-versions-drawer'
import { StickyPostHeader } from './sticky-post-header'
import { useWritingLeaveGuard } from './use-writing-leave-guard'
import { useWritingSession } from './use-writing-session'
import { MarkdownComparison } from './version-comparison'

export type PostEditorProps = {
  postId: string
  initial: DraftPost | null
  transport?: WritingTransport
  surface?: 'admin' | 'inline'
  publishedAt?: string
  publishedContent?: PostContent | null
  initialBodyMinHeight?: number
  initialScrollY?: number
  footerSlot?: ReactNode
  onExitInline?: () => void
}

const transport: WritingTransport = { read: readDraftAction, write: writeDraftAction, inspect: inspectDraftOperationAction }
const LINK_BUTTON = { variant: 'link', size: 'text' } as const
const QUIET_BUTTON = { variant: 'quiet', size: 'text' } as const

// 对照要解析并高亮整篇正文。打开时显示当时的输入，之后连续输入期间不逐次重算，停顿后再更新。
const COMPARISON_SETTLE_MS = 200

function EditorComparison({ published, content, baseline, action }: {
  published: PublishedPost | null
  content: PostContent
  baseline: DraftPost | null
  action: ReactNode
}) {
  const { t } = useI18n()
  const settled = useSettled(content, COMPARISON_SETTLE_MS)
  return (
    <MarkdownComparison
      published={published}
      action={action}
      defaultShowAllContext
      compared={{
        label: t.posts.currentEditorText,
        revisionId: null,
        detail: baseline ? t.posts.draftBaselineRevision(baseline.revisionId) : t.posts.notSavedToServer,
        ...settled,
      }}
    />
  )
}

const ALLOWED_IMAGE_MIME = new Set<string>(mediaImageFormats.map(item => item.mediaType))

export function PostEditor({
  postId,
  initial,
  transport: connection = transport,
  surface = 'admin',
  publishedAt,
  publishedContent = null,
  initialBodyMinHeight = 0,
  initialScrollY,
  footerSlot,
  onExitInline,
}: PostEditorProps) {
  const isInline = surface === 'inline'
  const { locale, t } = useI18n()
  const prefix = useId()
  const router = useRouter()
  const headerRef = useRef<HTMLElement>(null)
  const markdownEditorRef = useRef<MarkdownEditorHandle>(null)
  const comparisonRef = useRef<HTMLDivElement>(null)
  const lastRefreshedRevisionRef = useRef<number | null>(initial?.revisionId ?? null)

  const [comparison, setComparison] = useState<PublishedPost | null>(null)
  const [comparisonOpen, setComparisonOpen] = useState(false)
  const [comparisonLoads, setComparisonLoads] = useState(0)
  const [comparisonBusy, setComparisonBusy] = useState(false)
  const [comparisonFeedback, setComparisonFeedback] = useState<ReturnType<typeof publishedPostReadSchema.parse> | null>(null)
  const [pendingDeleteCopySessionId, setPendingDeleteCopySessionId] = useState<string | null>(null)
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false)
  const [metadataDialogOpen, setMetadataDialogOpen] = useState(false)
  const [imageDialogOpen, setImageDialogOpen] = useState(false)
  const [versionsDrawerOpen, setVersionsDrawerOpen] = useState(false)
  const [tocDrawerOpen, setTocDrawerOpen] = useState(false)
  const [viewMode, setViewMode] = useState<EditorViewMode>('visual')
  const [editorReady, setEditorReady] = useState(false)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [imageUploadError, setImageUploadError] = useState<string | null>(null)

  const { session, snapshot } = useWritingSession({
    postId,
    initial,
    transport: connection,
    passiveRecovery: isInline,
  })
  const { content, remote, candidates, feedback, lastConfirmed, pending } = snapshot
  const settledBody = useSettled(content.body, COMPARISON_SETTLE_MS)
  const headings = useMemo<MarkdownHeading[]>(() => {
    if (!settledBody || settledBody.length > 250_000 || !/^#{2,3}[ \t]/m.test(settledBody)) {
      return []
    }
    return extractMarkdownHeadings(settledBody)
  }, [settledBody])

  const navigate = useCallback((href: string) => router.push(href as Route, { scroll: false }), [router])
  const { pendingNavigation, cancelNavigation, confirmNavigation, leaveDescription } = useWritingLeaveGuard(snapshot.shouldWarn, navigate)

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
      const detail = (event as CustomEvent<{ postId?: string }>).detail
      if (detail?.postId === snapshot.postId) {
        void session.checkServer()
      }
    }
    window.addEventListener('online', check)
    window.addEventListener('nimora:draft-saved', handleAgentDraftSaved)
    return () => {
      window.removeEventListener('online', check)
      window.removeEventListener('nimora:draft-saved', handleAgentDraftSaved)
    }
  }, [session, snapshot.postId])

  useEffect(() => {
    if (isInline) return
    const pathname = snapshot.isNew ? routes.admin.newDraft(snapshot.postId) : routes.admin.post(snapshot.postId)
    if (`${location.pathname}${location.search}` !== pathname) router.replace(pathname, { scroll: false })
  }, [isInline, router, snapshot.isNew, snapshot.postId])

  useEffect(() => {
    if (comparisonLoads > 0) comparisonRef.current?.scrollIntoView()
  }, [comparisonLoads])

  function editContent(patch: Partial<PostContent>) {
    session.edit({ ...content, ...patch })
  }

  function edit(field: 'title' | 'description' | 'body', value: string) {
    editContent({ [field]: value })
  }

  const hasUnpublishedDraftChanges =
    isInline && publishedContent !== null && !samePostContent(content, publishedContent)

  async function handleImageFiles(files: File[]) {
    const imageFile = files.find(file => ALLOWED_IMAGE_MIME.has(file.type))
    if (!imageFile) {
      setImageUploadError(t.editor.unsupportedImageType)
      return
    }
    const insertion = markdownEditorRef.current?.prepareImageInsertion() ?? null
    if (!insertion) return

    setUploadingImage(true)
    setImageUploadError(null)
    try {
      const uploaded = await uploadMediaFile({ id: crypto.randomUUID(), file: imageFile })
      const markdown = formatMarkdownImage(uploaded.id, uploaded.originalName)
      if (!insertion.insert(markdown)) {
        setImageUploadError(t.editor.uploadImageFailed)
      }
    } catch (cause) {
      setImageUploadError(cause instanceof Error ? cause.message : t.editor.uploadImageFailed)
    } finally {
      insertion.release()
      setUploadingImage(false)
    }
  }

  function handleRequestExitInline() {
    if (!onExitInline) return
    if (snapshot.shouldWarn) {
      setExitConfirmOpen(true)
      return
    }
    onExitInline()
  }

  async function refreshComparison() {
    setComparisonBusy(true)
    setComparisonFeedback(null)
    try {
      const result = publishedPostReadSchema.parse(await readPublishedPostAction(postId))
      setComparisonFeedback(result)
      if (result.status === 'success') {
        setComparison(result.value)
        setComparisonOpen(true)
        setComparisonLoads(count => count + 1)
      }
    } catch {
      setComparisonFeedback({ status: 'error', message: t.posts.loadPublishedError })
    } finally {
      setComparisonBusy(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const submitter = event.nativeEvent instanceof SubmitEvent ? event.nativeEvent.submitter : null
    session.submit(submitter instanceof HTMLButtonElement && submitter.value === 'publish' ? 'publish' : 'save')
  }

  const decisionBlocked = snapshot.manualBusy || snapshot.recoveryRequired || snapshot.serverStatus === 'conflict'
    || snapshot.serverStatus === 'missing' || snapshot.serverStatus === 'interrupted'
  const blocked = decisionBlocked || pending !== null
  const confirmedCurrent = lastConfirmed && samePostContent(content, lastConfirmed.content)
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

  const comparisonActive = comparisonOpen && comparisonFeedback?.status === 'success'

  const headerActionControls = (
    <div className="flex shrink-0 items-center gap-1.5">
      <Button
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
      </Button>
      {isInline && onExitInline && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label={t.editor.exitInline}
          title={t.editor.exitInline}
          onClick={handleRequestExitInline}
          className="px-2.5"
        >
          <ArrowLeftIcon />
          <span>{t.editor.doneEditing}</span>
        </Button>
      )}
    </div>
  )

  const sidebarToolbar = (
    <div
      role="toolbar"
      aria-label={t.editor.toolbarLabel}
      className="flex flex-wrap items-center gap-1.5 border-b border-border/70 pb-4"
    >
      {viewMode === 'visual' && !comparisonActive && (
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
      )}
      {!comparisonActive && (
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-pressed={imageDialogOpen}
          title={t.editor.imageBlock}
          aria-label={t.editor.imageBlock}
          onClick={() => setImageDialogOpen(true)}
        >
          <ImagePlusIcon />
        </Button>
      )}
      <div className="inline-flex items-center rounded-full border border-border bg-muted/40 p-0.5">
        <Button
          type="button"
          size="sm"
          variant={!comparisonActive && viewMode === 'visual' ? 'default' : 'ghost'}
          aria-pressed={!comparisonActive && viewMode === 'visual'}
          aria-label={t.editor.modeVisual}
          title={t.editor.modeVisual}
          onClick={() => {
            setComparisonOpen(false)
            setViewMode('visual')
          }}
          className="h-7 px-2.5"
        >
          <PenLineIcon />
          <span className="hidden sm:inline">{t.editor.modeVisual}</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant={!comparisonActive && viewMode === 'source' ? 'default' : 'ghost'}
          aria-pressed={!comparisonActive && viewMode === 'source'}
          aria-label={t.editor.modeSource}
          title={t.editor.modeSource}
          onClick={() => {
            setComparisonOpen(false)
            setViewMode('source')
          }}
          className="h-7 px-2.5"
        >
          <Code2Icon />
          <span className="hidden sm:inline">{t.editor.modeSource}</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant={comparisonActive ? 'default' : 'ghost'}
          aria-pressed={comparisonActive}
          aria-label={t.posts.diffViewMode}
          title={t.posts.diffViewMode}
          disabled={comparisonBusy}
          onClick={() => {
            if (comparisonActive) {
              setComparisonOpen(false)
            } else {
              void refreshComparison()
            }
          }}
          className="h-7 px-2.5"
        >
          <Columns2Icon />
          <span className="hidden sm:inline">{t.posts.diffViewMode}</span>
        </Button>
      </div>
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
        {candidates.length > 0 && (
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs font-medium text-foreground">
            {candidates.length}
          </span>
        )}
      </Button>
    </div>
  )

  return (
    <>
      <StickyPostHeader
        title={content.title}
        headings={headings}
        sentinelRef={headerRef}
        actions={headerActionControls}
        onChapterClick={headings.length > 0 ? () => setTocDrawerOpen(true) : undefined}
      />
      <form id={`${prefix}-form`} aria-label={t.posts.draftFormLabel} method="post" onSubmit={handleSubmit}>
        <Panes
          split="reading"
          side={
            <div className="space-y-6">
              {headings.length > 0 && (
                <div className="hidden md:block md:min-h-0 md:overflow-y-auto md:border-b md:pb-6">
                  <TableOfContents headings={headings} variant="sidebar" />
                </div>
              )}
              {sidebarToolbar}
              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" name="intent" value="save" disabled={blocked} aria-busy={snapshot.manualBusy}>
                  {snapshot.manualBusy ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
                  {t.editor.saveDraftBtn}
                </Button>
                <MagneticButton type="submit" variant="default" name="intent" value="publish" disabled={blocked} aria-busy={snapshot.manualBusy}>
                  {snapshot.manualBusy ? <Loader2Icon className="animate-spin" /> : <SendIcon />}
                  {t.editor.publishBtn}
                </MagneticButton>
              </div>
              <div className="space-y-3">
                {hasUnpublishedDraftChanges && (
                  <p role="status" className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    {t.posts.unpublishedDraftNotice}
                  </p>
                )}
                <div aria-label={t.posts.savingStatusLabel} aria-live="polite" className="space-y-1 text-sm text-muted-foreground">
                  <p>{snapshot.localStatus === 'saved' ? t.posts.localSaved : snapshot.localStatus === 'saving' ? t.posts.localSaving : snapshot.localStatus === 'failed' ? t.posts.localFailed : t.posts.localIdle}</p>
                  <p>{serverLabel}</p>
                  {confirmedCurrent && <p role="status">{lastConfirmed.via === 'receipt'
                    ? lastConfirmed.intent === 'publish' ? t.posts.confirmedReceiptPublish : t.posts.confirmedReceiptSave
                    : lastConfirmed.intent === 'publish' ? t.posts.confirmedPublished : t.posts.confirmedSaved}</p>}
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
              <div className="flex flex-wrap gap-x-6 gap-y-3 border-t pt-6 md:flex-col md:items-start">
                <Button type="button" {...QUIET_BUTTON} disabled={comparisonBusy} onClick={() => { void refreshComparison() }}>
                  <Columns2Icon />
                  {comparisonBusy ? t.posts.loadingPublishedVersion : comparisonOpen ? t.posts.refreshComparison : t.posts.compareWithPublished}
                </Button>
                {comparisonFeedback?.status === 'error' && (
                  <div role="alert" className="w-full space-y-2 text-sm text-destructive">
                    <p>{comparisonFeedback.message}</p>
                    {comparisonFeedback.signInRequired && <a href={routes.admin.login} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{t.posts.signInNewTab}</a>}
                  </div>
                )}
                {isInline ? (
                  <Button asChild {...QUIET_BUTTON}>
                    <Link href={routes.admin.post(snapshot.postId)}>
                      <ExternalLinkIcon />
                      {t.editor.openAdminWorkspace}
                    </Link>
                  </Button>
                ) : (
                  <>
                    {remote && (
                      <nav aria-label={t.posts.draftToolsLabel} className="flex flex-wrap gap-x-6 gap-y-3 md:flex-col md:items-start">
                        <Button asChild {...QUIET_BUTTON}>
                          <a href={routes.admin.postHistory(snapshot.postId)}><HistoryIcon />{t.posts.revisionHistory}</a>
                        </Button>
                        <Button asChild {...QUIET_BUTTON}>
                          <a href={routes.admin.postExport(snapshot.postId)} download><DownloadIcon />{t.posts.downloadSavedDraft}</a>
                        </Button>
                      </nav>
                    )}
                    <p className="w-full break-all font-mono text-xs text-muted-foreground/70">
                      /blog/{snapshot.postId}
                    </p>
                  </>
                )}
              </div>
            </div>
          }
        >
          <div className="max-w-160 space-y-6">
            {!isInline && (
              <Button asChild variant="quiet" size="text" className="flex w-fit gap-0.5">
                <Link href={routes.admin.posts}>
                  <ChevronLeftIcon className="-ml-1" />
                  {t.posts.backToPosts}
                </Link>
              </Button>
            )}

            {snapshot.recoveryRequired && (
              <section aria-label={t.posts.localRecoveryTitle} className="space-y-4 rounded-lg border border-border p-4">
                <h2 className="font-medium">{t.posts.localRecoveryTitle}</h2>
                <p className="text-sm text-muted-foreground">{t.posts.localRecoveryDesc}</p>
                <ul className="space-y-4">
                  {candidates.map(copy => (
                    <li key={copy.sessionId} className="space-y-2 border-t border-border pt-3">
                      <p>{copy.content.title || t.posts.untitledDraft}</p>
                      <p className="text-xs break-all text-muted-foreground">{copy.postId} · <time dateTime={copy.updatedAt}>{copy.updatedAt}</time></p>
                      <details>
                        <summary className="cursor-pointer text-sm">{t.posts.reviewLocalText}</summary>
                        <pre className="max-h-48 overflow-auto whitespace-pre-wrap text-xs">{copy.content.body}</pre>
                      </details>
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" onClick={() => { void session.recover(copy) }}>
                          <RotateCcwIcon />
                          {t.posts.recoverThisCopy}
                        </Button>
                        <Button
                          type="button"
                          {...LINK_BUTTON}
                          onClick={() => setPendingDeleteCopySessionId(copy.sessionId)}
                        >
                          <Trash2Icon />
                          {t.posts.deleteLocalCopy}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
                <Button type="button" onClick={() => { void session.skipRecovery() }}>
                  <ArrowRightIcon />
                  {t.posts.continueWithoutRestoring}
                </Button>
              </section>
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
                    <Button type="button" onClick={() => { void session.useServer() }}>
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
                  <Button type="button" onClick={() => { void session.checkServer() }}>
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

            <header ref={headerRef} className="mb-8 space-y-3">
              <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                <div className="flex flex-wrap items-center gap-2">
                  {displayedDate && (
                    <time dateTime={displayedDate}>
                      {formatDate(displayedDate, locale, 'long')}
                    </time>
                  )}
                  {displayedDate && content.category && <span aria-hidden="true">·</span>}
                  {content.category && (
                    <button
                      type="button"
                      onClick={() => setMetadataDialogOpen(true)}
                      className="rounded-full border border-border px-2.5 py-0.5 text-xs text-foreground transition-colors hover:bg-muted"
                    >
                      {content.category}
                    </button>
                  )}
                </div>
                {headerActionControls}
              </div>

              <h1 className="text-2xl leading-snug font-medium">
                <button
                  type="button"
                  onClick={() => setMetadataDialogOpen(true)}
                  className={cn(
                    'group inline-flex max-w-full cursor-pointer items-baseline gap-2 rounded-md text-left transition-colors outline-offset-4 outline-ring hover:text-foreground/80 focus-visible:outline-2',
                    !content.title && 'text-muted-foreground',
                  )}
                >
                  <span>{content.title || t.editor.titlePlaceholder}</span>
                  <PencilIcon
                    className="size-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-70"
                    aria-hidden="true"
                  />
                </button>
              </h1>

              {content.tags.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {content.tags.map(tag => (
                    <li key={tag}>
                      <button
                        type="button"
                        onClick={() => setMetadataDialogOpen(true)}
                        className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
                      >
                        #{tag}
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {content.description && (
                <p>
                  <button
                    type="button"
                    onClick={() => setMetadataDialogOpen(true)}
                    className="cursor-pointer rounded-md text-left text-muted-foreground transition-colors outline-offset-4 outline-ring hover:text-foreground focus-visible:outline-2"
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
                  className="mt-2 block w-full overflow-hidden rounded-xl border border-border bg-muted text-left transition-opacity hover:opacity-95"
                >
                  <img
                    src={content.coverImage}
                    alt={content.title}
                    className="max-h-96 w-full object-cover"
                  />
                </button>
              )}
            </header>

            {comparisonActive && (
              <div ref={comparisonRef} className="scroll-mt-(--anchor-top)">
                <EditorComparison
                  published={comparison}
                  content={content}
                  baseline={remote}
                  action={
                    <Button type="button" {...LINK_BUTTON} onClick={() => setComparisonOpen(false)}>
                      <XIcon />
                      {t.posts.diffClosePreview}
                    </Button>
                  }
                />
              </div>
            )}

            <div
              className={comparisonActive ? 'hidden' : 'space-y-3'}
              style={!editorReady && initialBodyMinHeight > 0 ? { minHeight: `${initialBodyMinHeight}px` } : undefined}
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
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                onRequestImage={() => setImageDialogOpen(true)}
                onReady={() => {
                  setEditorReady(true)
                  if (initialScrollY !== undefined && initialScrollY > 0) {
                    requestAnimationFrame(() => {
                      window.scrollTo({ top: initialScrollY })
                    })
                  }
                }}
                value={content.body}
                onChange={value => edit('body', value)}
                onImageFiles={files => void handleImageFiles(files)}
              />
              {uploadingImage && (
                <p role="status" className="text-xs text-muted-foreground">
                  {t.editor.uploadingImage}
                </p>
              )}
              {imageUploadError && (
                <p role="alert" className="text-sm text-destructive">
                  {imageUploadError}
                </p>
              )}
            </div>

            {footerSlot}
          </div>
        </Panes>
      </form>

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

      {headings.length > 0 && (
        <TableOfContentsDrawer
          headings={headings}
          open={tocDrawerOpen}
          onOpenChange={setTocDrawerOpen}
        />
      )}

      <MobileDock
        label={t.posts.editorDockLabel}
        hideOnInputFocus={false}
        hideOnScrollDown={false}
      >
        {viewMode === 'visual' && !comparisonActive && (
          <MobileDockButton
            icon={<PlusIcon />}
            label={t.posts.quickInsertBtn}
            onClick={event => markdownEditorRef.current?.toggleInsertMenu(event.currentTarget)}
          />
        )}
        <MobileDockButton
          icon={<HistoryIcon />}
          label={t.posts.openRevisionsDrawer}
          badge={candidates.length > 0 ? candidates.length : undefined}
          onClick={() => setVersionsDrawerOpen(true)}
        />
        <MobileDockDivider />
        <MobileDockButton
          type="submit"
          form={`${prefix}-form`}
          name="intent"
          value="save"
          tone="primary"
          disabled={blocked}
          icon={snapshot.manualBusy ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
          label={t.posts.quickSaveBtn}
        />
      </MobileDock>

      <PostVersionsDrawer
        open={versionsDrawerOpen}
        onOpenChange={setVersionsDrawerOpen}
        postId={snapshot.postId}
        hasRemote={remote !== null}
        currentContent={content}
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
                void session.discardCurrent().then(() => onExitInline?.())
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
