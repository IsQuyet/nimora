'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Route } from 'next'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronLeftIcon,
  CloudUploadIcon,
  Code2Icon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  EyeIcon,
  FileCode2Icon,
  HistoryIcon,
  ImageIcon,
  Loader2Icon,
  MoreHorizontalIcon,
  PenLineIcon,
  PlusIcon,
  SaveIcon,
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
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  FloatingDock,
  FloatingDockButton,
  FloatingDockDivider,
  FloatingDockSegment,
  FloatingDockStatus,
} from '@/components/layout/floating-dock'
import { Panes } from '@/components/layout/panes'
import { useSettled } from '@/hooks/useSettled'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { createUuid } from '@/lib/uuid'
import { cn } from '@/lib/utils'
import {
  AGENT_PROPOSAL_APPLY_EVENT,
  publishLiveWritingContext,
  type AgentProposalApplyPayload,
} from '@/lib/writing-context-bridge'
import { extractMarkdownHeadings, type MarkdownHeading } from '@/modules/markdown/headings'
import { extractMermaidBlocks, type MermaidSvgMap } from '@/modules/markdown/mermaid-static'
import { MarkdownEditor, type MarkdownEditorHandle } from '@/modules/markdown/ui/editor'
import { prerenderMermaidBlocks } from '@/modules/markdown/ui/mermaid-prerender'
import { MarkdownPreviewLoader } from '@/modules/markdown/ui/preview-loader'
import { MarkdownProse } from '@/modules/markdown/ui/prose'
import { TableOfContents } from '@/modules/markdown/ui/toc'
import { formatMarkdownImage, mediaImageFormats } from '@/modules/media/model'
import { uploadMediaFile } from '@/modules/media/upload-client'
import {
  createIndexedDbLocalDraftStore,
  type LocalDraft,
  type LocalDraftStore,
} from '../local-drafts'
import {
  normalizePostContent,
  postContentSchema,
  samePostContent,
  type PostContent,
  type PostSummary,
  type PostVisibility,
  type ServerPost,
} from '../model'
import {
  listServerPostsAction,
  pushPostAction,
  readPostAction,
  savePostMermaidSvgsAction,
} from '../server/actions/writing'
import { AdminPostManagementRail, buildFrontmatterPreview } from './admin-post-management-rail'
import { AdminPostSourceEditor, type SourceEditorHandle } from './admin-post-source-editor'
import { ArticleHeader } from './article-header'
import { PostImageDialog } from './post-image-dialog'
import { PostMetadataDialog } from './post-metadata-dialog'
import { PostVersionsDrawer } from './post-versions-drawer'
import { StickyPostHeader } from './sticky-post-header'
import { useWritingLeaveGuard } from './use-writing-leave-guard'
import { MarkdownVisualBlockDiff } from './version-comparison'

export type PostEditorProps = {
  /** 服务器文章 ID（新建页未推送前可为 null 或预分配 UUID）。 */
  postId: string | null
  initial: ServerPost | null
  surface?: 'admin' | 'inline'
  initialMermaidSvgs?: MermaidSvgMap
  showDiffGutter?: boolean
  diffDefaultView?: 'rendered' | 'source'
  diffFoldUnchanged?: boolean
  localDraftStore?: LocalDraftStore
  footerSlot?: ReactNode
  editing?: boolean
  readingDock?: ReactNode
  onExitInline?: () => void
  onServerPostUpdated?: (post: ServerPost) => void
}

const HEADINGS_SETTLE_MS = 200
const ALLOWED_IMAGE_MIME = new Set<string>(mediaImageFormats.map(item => item.mediaType))
type AdminWorkbenchView = 'source' | 'preview' | 'visual'

function emptyContent(): PostContent {
  return {
    title: '',
    date: null,
    category: '',
    tags: [],
    coverImage: '',
    body: '',
  }
}

function downloadMarkdownFile(filename: string, content: PostContent) {
  const fm = buildFrontmatterPreview(null, content)
  const heading = content.title.trim() ? `# ${content.title.trim()}\n\n` : ''
  const blob = new Blob([`${fm}\n\n${heading}${content.body}`], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function PostEditor({
  postId: initialPostId,
  initial,
  surface = 'admin',
  initialMermaidSvgs,
  showDiffGutter = true,
  diffDefaultView = 'rendered',
  diffFoldUnchanged = true,
  localDraftStore: injectedDraftStore,
  footerSlot,
  editing = true,
  readingDock,
  onExitInline,
  onServerPostUpdated,
}: PostEditorProps) {
  const isInline = surface === 'inline'
  const reading = isInline && !editing
  const { t } = useI18n()
  const prefix = useId()
  const router = useRouter()
  const headerRef = useRef<HTMLElement>(null)
  const markdownEditorRef = useRef<MarkdownEditorHandle>(null)
  const sourceEditorRef = useRef<SourceEditorHandle>(null)

  const [draftStore] = useState<LocalDraftStore>(() => injectedDraftStore ?? createIndexedDbLocalDraftStore())

  const [serverPost, setServerPost] = useState<ServerPost | null>(initial)
  const [content, setContent] = useState<PostContent>(() =>
    initial ? normalizePostContent(initial) : emptyContent(),
  )
  const [savedBaseline, setSavedBaseline] = useState<PostContent>(() =>
    initial ? normalizePostContent(initial) : emptyContent(),
  )
  const [activeLocalDraftId, setActiveLocalDraftId] = useState<string | null>(null)
  const [localDrafts, setLocalDrafts] = useState<LocalDraft[]>([])

  const [adminView, setAdminView] = useState<AdminWorkbenchView>('source')
  const [metadataDialogOpen, setMetadataDialogOpen] = useState(false)
  const [imageDialogOpen, setImageDialogOpen] = useState(false)
  const [versionsDrawerOpen, setVersionsDrawerOpen] = useState(false)
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false)
  const [fullDraftsDialog, setFullDraftsDialog] = useState<LocalDraft[] | null>(null)

  // Push 弹窗状态：支持新建文章（公开/私有）或替换任意已有服务器文章（附实时 Diff）
  const [pushDialogOpen, setPushDialogOpen] = useState(false)
  const [pushMode, setPushMode] = useState<'create' | 'replace'>(() => (initial ? 'replace' : 'create'))
  const [createVisibility, setCreateVisibility] = useState<PostVisibility>('public')
  const [availableTargets, setAvailableTargets] = useState<PostSummary[]>([])
  const [selectedTargetId, setSelectedTargetId] = useState<string>(initial?.id ?? '')
  const [targetPostDetail, setTargetPostDetail] = useState<ServerPost | null>(initial)
  const [loadingTargets, setLoadingTargets] = useState(false)
  const [pushing, setPushing] = useState(false)
  const [pushError, setPushError] = useState<string | null>(null)
  const [statusNotice, setStatusNotice] = useState<string | null>(null)
  const [copiedMarkdown, setCopiedMarkdown] = useState(false)
  const [copiedFullMarkdown, setCopiedFullMarkdown] = useState(false)
  const [mermaidSvgs, setMermaidSvgs] = useState<MermaidSvgMap | undefined>(initialMermaidSvgs)

  const isDirty = !samePostContent(content, savedBaseline)
  const settledBody = useSettled(content.body, HEADINGS_SETTLE_MS)
  const headings = useMemo<MarkdownHeading[]>(() => {
    if (!settledBody || settledBody.length > 250_000 || !/^#{2,3}[ \t]/m.test(settledBody)) {
      return []
    }
    return extractMarkdownHeadings(settledBody)
  }, [settledBody])

  const refreshLocalDrafts = useCallback(async () => {
    try {
      const drafts = await draftStore.list()
      setLocalDrafts(drafts)
    } catch {
      // 隐私模式下 IndexedDB 不可用时保持内存编辑可用
    }
  }, [draftStore])

  useEffect(() => {
    let active = true
    void draftStore
      .list()
      .then(drafts => {
        if (active) setLocalDrafts(drafts)
      })
      .catch(() => {
        // 隐私模式下 IndexedDB 不可用时保持内存编辑可用
      })
    return () => {
      active = false
      if (!injectedDraftStore) {
        draftStore.close()
      }
    }
  }, [draftStore, injectedDraftStore])

  // 同步正在编辑的内容到全站 AI 抽屉上下文（仅处于编辑状态时）
  useEffect(() => {
    if (reading) return
    publishLiveWritingContext({
      id: serverPost?.id ?? initialPostId ?? activeLocalDraftId ?? 'local',
      title: content.title,
      date: content.date,
      body: content.body,
      versionId: serverPost?.currentVersionId ?? null,
    })
  }, [activeLocalDraftId, content.body, content.date, content.title, initialPostId, reading, serverPost])

  useEffect(() => {
    if (!reading) return () => publishLiveWritingContext(null)
  }, [reading])

  // 接收用户明确批准的 AI 改稿提案，仅落入当前编辑区，不自动 Push 或公开
  useEffect(() => {
    if (reading) return
    function handleProposal(event: Event) {
      const detail = (event as CustomEvent<AgentProposalApplyPayload>).detail
      if (!detail || typeof detail.body !== 'string') return
      if (detail.postId && serverPost?.id && detail.postId !== serverPost.id) return
      setContent(prev => ({
        ...prev,
        ...(typeof detail.title === 'string' && detail.title.trim() ? { title: detail.title } : {}),
        body: detail.body,
      }))
      setStatusNotice(null)
    }
    window.addEventListener(AGENT_PROPOSAL_APPLY_EVENT, handleProposal)
    return () => window.removeEventListener(AGENT_PROPOSAL_APPLY_EVENT, handleProposal)
  }, [reading, serverPost?.id])

  const navigate = useCallback((href: string) => router.push(href as Route, { scroll: false }), [router])
  const { pendingNavigation, cancelNavigation, confirmNavigation, leaveDescription } = useWritingLeaveGuard(
    !reading && isDirty,
    navigate,
  )

  function editContent(patch: Partial<PostContent>) {
    setContent(prev => ({ ...prev, ...patch }))
    setStatusNotice(null)
    setPushError(null)
  }

  function editBody(value: string) {
    editContent({ body: value })
  }

  const handleSaveLocalDraft = useCallback(
    async (options: { asNew?: boolean; replaceDraftId?: string } = {}): Promise<boolean> => {
      const result = await draftStore.save({
        id: options.asNew ? undefined : activeLocalDraftId,
        replaceDraftId: options.replaceDraftId,
        content,
        sourcePostId: serverPost?.id ?? null,
        sourceVersionId: serverPost?.currentVersionId ?? null,
      })
      if (result.status === 'invalid') {
        toast.error(result.message)
        return false
      }
      if (result.status === 'full') {
        setFullDraftsDialog(result.drafts)
        return false
      }
      setActiveLocalDraftId(result.draft.id)
      setSavedBaseline(normalizePostContent(result.draft.content))
      setStatusNotice(t.posts.localDraftSaved)
      toast.success(t.posts.localDraftSaved)
      await refreshLocalDrafts()
      return true
    },
    [activeLocalDraftId, content, draftStore, refreshLocalDrafts, serverPost, t.posts.localDraftSaved],
  )

  // Ctrl/Cmd+S 主动保存到本地草稿箱（不自动写入服务器）
  useEffect(() => {
    if (reading) return
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
      if (event.key.toLowerCase() !== 's') return
      event.preventDefault()
      void handleSaveLocalDraft()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleSaveLocalDraft, reading])

  // 打开 Push 弹窗时刷新可选目标文章列表与目标正文用于对比
  async function openPushDialog() {
    const validated = postContentSchema.safeParse(content)
    if (!validated.success) {
      toast.error(validated.error.issues[0]?.message ?? t.editor.titlePlaceholder)
      return
    }
    setPushError(null)
    setPushDialogOpen(true)
    setPushMode(serverPost ? 'replace' : 'create')
    setSelectedTargetId(serverPost?.id ?? '')
    setTargetPostDetail(serverPost)
    setLoadingTargets(true)
    try {
      const listed = await listServerPostsAction()
      if (listed.status === 'success') {
        setAvailableTargets(listed.value)
        if (!serverPost && listed.value.length > 0 && !selectedTargetId) {
          setSelectedTargetId(listed.value[0].id)
        }
      }
    } finally {
      setLoadingTargets(false)
    }
  }

  const effectiveTargetDetail =
    serverPost && selectedTargetId === serverPost.id ? serverPost : targetPostDetail

  useEffect(() => {
    if (!pushDialogOpen || pushMode !== 'replace' || !selectedTargetId) return
    if (serverPost && selectedTargetId === serverPost.id) return
    let active = true
    void readPostAction(selectedTargetId).then(res => {
      if (active && res.status === 'success') {
        setTargetPostDetail(res.value)
      }
    })
    return () => {
      active = false
    }
  }, [pushDialogOpen, pushMode, selectedTargetId, serverPost])

  async function syncMermaidCache(targetId: string, body: string) {
    if (extractMermaidBlocks(body).length === 0) return
    try {
      const svgs = await prerenderMermaidBlocks(body)
      if (Object.keys(svgs).length === 0) return
      setMermaidSvgs(prev => ({ ...prev, ...svgs }))
      await savePostMermaidSvgsAction({ postId: targetId, svgs })
    } catch {
      // 预渲染失败不影响文章保存
    }
  }

  async function handleConfirmPush() {
    if (pushing) return
    const validated = postContentSchema.safeParse(content)
    if (!validated.success) {
      setPushError(validated.error.issues[0]?.message ?? 'Invalid article content.')
      return
    }

    const isCreate = pushMode === 'create'
    const targetId = isCreate ? createUuid() : selectedTargetId
    if (!targetId) {
      setPushError('Select a target article to replace.')
      return
    }

    let expectedVersionId: string | null = null
    let expectedWriteGeneration: number | null = null
    if (!isCreate) {
      const target = effectiveTargetDetail?.id === targetId ? effectiveTargetDetail : null
      if (!target) {
        setPushError('Could not load target article baseline.')
        return
      }
      expectedVersionId = target.currentVersionId
      expectedWriteGeneration = target.writeGeneration
    }

    setPushing(true)
    setPushError(null)
    try {
      const result = await pushPostAction({
        postId: targetId,
        operationId: createUuid(),
        expectedVersionId,
        expectedWriteGeneration,
        visibility: isCreate ? createVisibility : undefined,
        content: validated.data,
      })

      if (result.status === 'conflict') {
        setTargetPostDetail(result.current)
        if (result.current && serverPost?.id === result.current.id) {
          setServerPost(result.current)
        }
        setPushError(t.posts.pushConflictNotice)
        return
      }
      if (result.status !== 'success') {
        setPushError(result.message)
        return
      }

      const pushed = result.value.post
      const nextContent = normalizePostContent(pushed)
      setServerPost(pushed)
      setContent(nextContent)
      setSavedBaseline(nextContent)
      setPushDialogOpen(false)
      onServerPostUpdated?.(pushed)

      await syncMermaidCache(pushed.id, pushed.body)

      const notice = result.value.created
        ? t.posts.pushSuccessCreated
        : result.value.versionCreated
          ? t.posts.pushSuccessUpdated
          : t.posts.pushNoChanges
      setStatusNotice(notice)
      toast.success(notice)

      if (!isInline && location.pathname !== routes.admin.post(pushed.id)) {
        router.replace(routes.admin.post(pushed.id), { scroll: false })
      }
    } catch {
      setPushError(t.common.operationFailed)
    } finally {
      setPushing(false)
    }
  }

  function handleRequestExitInline() {
    if (!onExitInline) return
    if (!isDirty) {
      onExitInline()
      return
    }
    setExitConfirmOpen(true)
  }

  function prepareImageInsertion() {
    if (!isInline && adminView === 'source') {
      return sourceEditorRef.current?.prepareImageInsertion() ?? null
    }
    return markdownEditorRef.current?.prepareImageInsertion() ?? null
  }

  async function handleImageFiles(files: File[]) {
    const imageFile = files.find(file => ALLOWED_IMAGE_MIME.has(file.type))
    if (!imageFile) {
      toast.error(t.editor.unsupportedImageType, { id: 'nimora-editor-image-upload' })
      return
    }
    const insertion = prepareImageInsertion()
    if (!insertion) return
    const toastId = toast.loading(t.editor.uploadingImage, { id: 'nimora-editor-image-upload' })
    try {
      const uploaded = await uploadMediaFile({ id: createUuid(), file: imageFile })
      const markdown = formatMarkdownImage(uploaded.id, uploaded.originalName)
      if (!insertion.insert(markdown)) {
        toast.error(t.editor.uploadImageFailed, { id: toastId })
      } else {
        toast.dismiss(toastId)
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : t.editor.uploadImageFailed, { id: toastId })
    } finally {
      insertion.release()
    }
  }

  async function handleCopyMarkdown() {
    if (!navigator.clipboard?.writeText) return
    try {
      await navigator.clipboard.writeText(content.body)
      setCopiedMarkdown(true)
      toast.success(t.editor.copiedMarkdown)
      window.setTimeout(() => setCopiedMarkdown(false), 1800)
    } catch {}
  }

  async function handleCopyFullMarkdown() {
    if (!navigator.clipboard?.writeText) return
    try {
      const fm = buildFrontmatterPreview(serverPost?.id ?? null, content)
      const heading = content.title.trim() ? `# ${content.title.trim()}\n\n` : ''
      await navigator.clipboard.writeText(`${fm}\n\n${heading}${content.body}`)
      setCopiedFullMarkdown(true)
      toast.success(t.editor.copiedFullMarkdown)
      window.setTimeout(() => setCopiedFullMarkdown(false), 1800)
    } catch {}
  }

  const isAdminSource = !isInline && adminView === 'source'
  const isAdminPreview = !isInline && adminView === 'preview'
  const showVisualEditor = isInline || adminView === 'visual'
  const displayedDate = content.date ?? serverPost?.date ?? null

  const statusText =
    pushError ??
    statusNotice ??
    (isDirty ? t.posts.statusUnsaved : t.posts.statusIdle)

  const dockStatusTone = pushError
    ? ('error' as const)
    : pushing
      ? ('busy' as const)
      : statusNotice
        ? ('active' as const)
        : ('neutral' as const)

  const dockStatusSlot = (
    <>
      <FloatingDockDivider className="hidden md:block" />
      <FloatingDockStatus
        label={t.posts.savingStatusLabel}
        text={statusText}
        liveRole={statusNotice ? 'status' : undefined}
        tone={dockStatusTone}
        onClick={() => setVersionsDrawerOpen(true)}
        className={cn(
          statusNotice || pushError
            ? 'inline-flex max-md:rounded-full max-md:border max-md:border-border max-md:bg-popover/95 max-md:px-3 max-md:py-1.5 max-md:shadow-md max-md:backdrop-blur-md'
            : 'hidden md:inline-flex',
        )}
      />
    </>
  )

  return (
    <>
      <form
        id={`${prefix}-form`}
        aria-label={t.posts.draftFormLabel}
        onSubmit={event => {
          event.preventDefault()
          void openPushDialog()
        }}
      >
        <Panes
          split="reading"
          hideSideOnMobile={!isAdminSource}
          side={
            isAdminSource ? (
              <AdminPostManagementRail
                postId={serverPost?.id ?? initialPostId}
                content={content}
                serverPost={serverPost}
                mermaidSvgs={mermaidSvgs}
                onMermaidSvgsUpdated={svgs => setMermaidSvgs(prev => ({ ...prev, ...svgs }))}
                onVisibilityChanged={(visibility, date) => {
                  setServerPost(prev => (prev ? { ...prev, visibility, date } : prev))
                  if (date && !content.date) {
                    setContent(prev => ({ ...prev, date }))
                    setSavedBaseline(prev => ({ ...prev, date }))
                  }
                }}
                statusText={statusText}
                errorMessage={pushError}
              />
            ) : headings.length > 0 ? (
              <div className="md:min-h-0 md:overflow-y-auto md:pb-6">
                <TableOfContents headings={headings} />
              </div>
            ) : null
          }
        >
          <div className={cn('max-w-160', !isInline && 'pb-20', !isInline && !isAdminPreview && 'space-y-6')}>
            {!isInline && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <Button asChild variant="quiet" size="text" className="flex w-fit gap-0.5">
                  <Link href={routes.admin.posts}>
                    <ChevronLeftIcon className="-ml-1" />
                    {t.posts.backToPosts}
                  </Link>
                </Button>
                <div className="flex items-center gap-3">
                  {isAdminPreview && (
                    <span className="text-xs text-muted-foreground">{t.editor.previewBannerHint}</span>
                  )}
                  {serverPost?.visibility === 'public' && (
                    <Button asChild variant="quiet" size="text" className="flex w-fit gap-1">
                      <Link href={routes.post(serverPost.id)}>
                        {t.posts.viewPublished}
                        <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
                      </Link>
                    </Button>
                  )}
                </div>
              </div>
            )}

            <ArticleHeader
              headerRef={headerRef}
              content={content}
              date={displayedDate}
              inline={isInline}
              onEdit={reading || isAdminPreview ? undefined : () => setMetadataDialogOpen(true)}
            />

            <div>
              <Label id={`${prefix}-body-label`} htmlFor={`${prefix}-body`} className="sr-only">
                {t.editor.bodyLabel}
              </Label>
              {isAdminPreview ? (
                <MarkdownProse as="div" className="max-w-160">
                  <MarkdownPreviewLoader source={content.body} mermaidSvgs={mermaidSvgs} />
                </MarkdownProse>
              ) : showVisualEditor ? (
                <MarkdownEditor
                  key={`editor:${serverPost?.id ?? initialPostId ?? 'new'}`}
                  ref={markdownEditorRef}
                  id={`${prefix}-body`}
                  labelId={`${prefix}-body-label`}
                  variant="inline"
                  chromeless
                  immediatelyRender={isInline}
                  editable={!reading}
                  mermaidSvgs={mermaidSvgs}
                  diffBaseline={serverPost?.body ?? ''}
                  showDiffGutter={!reading && showDiffGutter}
                  onRequestImage={() => setImageDialogOpen(true)}
                  value={content.body}
                  onChange={editBody}
                  onImageFiles={files => void handleImageFiles(files)}
                />
              ) : (
                <AdminPostSourceEditor
                  ref={sourceEditorRef}
                  id={`${prefix}-body`}
                  labelId={`${prefix}-body-label`}
                  value={content.body}
                  placeholder={t.editor.sourcePlaceholder}
                  onChange={editBody}
                  onImageFiles={files => void handleImageFiles(files)}
                />
              )}
            </div>

            {footerSlot}
          </div>
        </Panes>
      </form>

      <StickyPostHeader title={content.title} headings={headings} sentinelRef={headerRef} />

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
        prepareInsertion={prepareImageInsertion}
      />

      {reading ? (
        readingDock
      ) : (
        <FloatingDock
          label={t.posts.editorDockLabel}
          status={isInline || !isAdminSource ? dockStatusSlot : undefined}
        >
          {!isInline && (
            <>
              <FloatingDockSegment
                label={t.editor.workbenchModeLabel}
                value={adminView}
                onValueChange={setAdminView}
                options={[
                  { value: 'source', label: t.editor.modeSource, icon: <Code2Icon />, responsiveLabel: true },
                  { value: 'preview', label: t.editor.modePreview, icon: <EyeIcon />, responsiveLabel: true },
                  { value: 'visual', label: t.editor.modeVisual, icon: <PenLineIcon />, responsiveLabel: true },
                ]}
              />
              <FloatingDockDivider />
            </>
          )}

          <div
            role="toolbar"
            aria-label={t.editor.toolbarLabel}
            className="inline-flex items-center gap-0.5"
          >
            {showVisualEditor && (
              <FloatingDockButton
                icon={<PlusIcon />}
                label={t.posts.quickInsertBtn}
                responsiveLabel
                onClick={event => markdownEditorRef.current?.toggleInsertMenu(event.currentTarget)}
              />
            )}
            {isAdminSource && (
              <FloatingDockButton
                icon={<ImageIcon />}
                label={t.editor.insertImageBtn}
                responsiveLabel
                onClick={() => setImageDialogOpen(true)}
              />
            )}
            <FloatingDockButton
              icon={<SlidersHorizontalIcon />}
              label={t.posts.metadataToggle}
              responsiveLabel
              aria-pressed={metadataDialogOpen}
              onClick={() => setMetadataDialogOpen(true)}
            />
            <FloatingDockButton
              icon={<SaveIcon />}
              label={t.posts.saveLocalDraftBtn}
              displayLabel={t.posts.quickSaveBtn}
              responsiveLabel
              onClick={() => void handleSaveLocalDraft()}
            />
            <FloatingDockButton
              icon={<HistoryIcon />}
              label={t.posts.versionsDrawerBtn}
              displayLabel={t.posts.openRevisionsDrawer}
              responsiveLabel
              aria-pressed={versionsDrawerOpen}
              badge={localDrafts.length > 0 ? localDrafts.length : undefined}
              onClick={() => setVersionsDrawerOpen(true)}
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <FloatingDockButton icon={<MoreHorizontalIcon />} label={t.editor.moreActions} iconOnly />
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="center" sideOffset={10} className="w-56">
                <DropdownMenuItem onSelect={() => void handleSaveLocalDraft({ asNew: true })}>
                  <SaveIcon aria-hidden="true" />
                  <span>{t.posts.saveAsLocalDraftBtn}</span>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void handleCopyMarkdown()}>
                  {copiedMarkdown ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
                  <span>{copiedMarkdown ? t.editor.copiedMarkdown : t.editor.copyMarkdown}</span>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void handleCopyFullMarkdown()}>
                  {copiedFullMarkdown ? <CheckIcon aria-hidden="true" /> : <FileCode2Icon aria-hidden="true" />}
                  <span>{copiedFullMarkdown ? t.editor.copiedFullMarkdown : t.editor.copyFullMarkdown}</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() =>
                    downloadMarkdownFile(`${(content.title.trim() || 'draft').slice(0, 40)}.md`, content)
                  }
                >
                  <DownloadIcon aria-hidden="true" />
                  <span>{t.posts.exportDraftBtn}</span>
                </DropdownMenuItem>
                {serverPost && (
                  <>
                    <DropdownMenuSeparator />
                    {isInline && (
                      <DropdownMenuItem asChild>
                        <Link href={routes.admin.post(serverPost.id)}>
                          <ExternalLinkIcon aria-hidden="true" />
                          <span>{t.editor.openAdminWorkspace}</span>
                        </Link>
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem asChild>
                      <Link href={routes.admin.postHistory(serverPost.id)}>
                        <HistoryIcon aria-hidden="true" />
                        <span>{t.editor.openFullHistory}</span>
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <a href={routes.admin.postExport(serverPost.id)}>
                        <DownloadIcon aria-hidden="true" />
                        <span>{t.common.export}</span>
                      </a>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <FloatingDockDivider />

          <FloatingDockButton
            type="button"
            tone="primary"
            disabled={pushing}
            aria-busy={pushing}
            icon={pushing ? <Loader2Icon className="animate-spin" /> : <CloudUploadIcon />}
            label={pushing ? t.posts.pushingBtn : t.posts.pushBtn}
            onClick={() => void openPushDialog()}
          />

          {isInline && onExitInline && (
            <FloatingDockButton
              icon={<ArrowLeftIcon />}
              label={t.editor.exitInline}
              displayLabel={t.editor.exitInlineShort}
              responsiveLabel
              onClick={handleRequestExitInline}
            />
          )}
        </FloatingDock>
      )}

      {/* Push 对话框：自由选择新建（公开/私有）或替换任意服务器文章 */}
      <Dialog open={pushDialogOpen} onOpenChange={setPushDialogOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t.posts.pushDialogTitle}</DialogTitle>
            <DialogDescription>{t.posts.pushDialogDesc}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={pushMode === 'create' ? 'default' : 'outline'}
                onClick={() => setPushMode('create')}
              >
                {t.posts.pushModeCreate}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={pushMode === 'replace' ? 'default' : 'outline'}
                disabled={!serverPost && availableTargets.length === 0}
                onClick={() => setPushMode('replace')}
              >
                {t.posts.pushModeReplace}
              </Button>
            </div>

            {pushMode === 'create' ? (
              <div className="space-y-2">
                <Label htmlFor={`${prefix}-push-visibility`}>{t.posts.importVisibilityLabel}</Label>
                <Select
                  value={createVisibility}
                  onValueChange={value => setCreateVisibility(value === 'private' ? 'private' : 'public')}
                >
                  <SelectTrigger id={`${prefix}-push-visibility`} className="w-48">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="public">{t.posts.visibilityPublic}</SelectItem>
                    <SelectItem value="private">{t.posts.visibilityPrivate}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor={`${prefix}-push-target`}>{t.posts.pushTargetLabel}</Label>
                  <Select
                    value={selectedTargetId}
                    onValueChange={setSelectedTargetId}
                    disabled={loadingTargets}
                  >
                    <SelectTrigger id={`${prefix}-push-target`} className="w-full">
                      <SelectValue placeholder={t.posts.pushTargetLabel} />
                    </SelectTrigger>
                    <SelectContent>
                      {availableTargets.map(item => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.title} ({item.visibility === 'public' ? t.posts.visibilityPublic : t.posts.visibilityPrivate})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {effectiveTargetDetail && (
                  <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    {effectiveTargetDetail.visibility === 'public'
                      ? t.posts.pushTargetNoticePublic
                      : t.posts.pushTargetNoticePrivate}
                  </p>
                )}

                {effectiveTargetDetail && (
                  <div className="max-h-72 overflow-y-auto rounded-xl border border-border p-3">
                    <MarkdownVisualBlockDiff
                      before={effectiveTargetDetail.body}
                      after={content.body}
                      defaultShowAllContext={!diffFoldUnchanged}
                    />
                  </div>
                )}
              </div>
            )}

            {pushError && (
              <p role="alert" className="text-sm text-destructive">
                {pushError}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={pushing} onClick={() => setPushDialogOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="button" disabled={pushing} onClick={() => void handleConfirmPush()}>
              {pushing ? <Loader2Icon className="animate-spin" /> : <CloudUploadIcon />}
              {pushing ? t.posts.pushingBtn : t.posts.pushBtn}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 草稿箱已满（5/5）显式覆盖选择对话框 */}
      <Dialog open={fullDraftsDialog !== null} onOpenChange={open => { if (!open) setFullDraftsDialog(null) }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t.posts.localDraftFullTitle}</DialogTitle>
            <DialogDescription>{t.posts.localDraftFullDesc}</DialogDescription>
          </DialogHeader>
          <ul className="space-y-2">
            {(fullDraftsDialog ?? []).map(draft => (
              <li
                key={draft.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
              >
                <span className="truncate font-medium">{draft.content.title || t.posts.untitled}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setFullDraftsDialog(null)
                    void handleSaveLocalDraft({ replaceDraftId: draft.id })
                  }}
                >
                  {t.posts.overwriteDraftBtn}
                </Button>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>

      <PostVersionsDrawer
        open={versionsDrawerOpen}
        onOpenChange={setVersionsDrawerOpen}
        serverPost={serverPost}
        currentContent={content}
        localDrafts={localDrafts}
        activeLocalDraftId={activeLocalDraftId}
        diffDefaultView={diffDefaultView}
        diffFoldUnchanged={diffFoldUnchanged}
        onOpenLocalDraft={draft => {
          setActiveLocalDraftId(draft.id)
          const loaded = normalizePostContent(draft.content)
          setContent(loaded)
          setSavedBaseline(loaded)
          setStatusNotice(null)
        }}
        onDeleteLocalDraft={draftId => {
          void draftStore.remove(draftId).then(() => {
            if (activeLocalDraftId === draftId) setActiveLocalDraftId(null)
            return refreshLocalDrafts()
          })
        }}
        onExportLocalDraft={draft =>
          downloadMarkdownFile(`${(draft.content.title.trim() || 'draft').slice(0, 40)}.md`, draft.content)
        }
        onLoadContentIntoEditor={loaded => {
          setContent(loaded)
          setStatusNotice(null)
        }}
        onRolledBack={nextPost => {
          const next = normalizePostContent(nextPost)
          setServerPost(nextPost)
          setContent(next)
          setSavedBaseline(next)
          onServerPostUpdated?.(nextPost)
        }}
      />

      {/* 站内路由离开保护 */}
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
            <AlertDialogCancel>{t.posts.stayOnPage}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmNavigation}>
              {t.posts.leavePageAction}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 主动退出就地编辑（有未保存修改时三选一：存为本地草稿并离开 / 放弃修改 / 取消） */}
      <AlertDialog open={exitConfirmOpen} onOpenChange={setExitConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.posts.unsavedExitTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.posts.unsavedExitDesc}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setExitConfirmOpen(false)
                void handleSaveLocalDraft().then(saved => {
                  if (saved) onExitInline?.()
                })
              }}
            >
              {t.posts.saveAndExitBtn}
            </Button>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setExitConfirmOpen(false)
                setContent(savedBaseline)
                onExitInline?.()
              }}
            >
              {t.posts.discardAndExitBtn}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
