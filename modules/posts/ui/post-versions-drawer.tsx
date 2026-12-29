'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  DownloadIcon,
  ExternalLinkIcon,
  EyeIcon,
  FileTextIcon,
  HistoryIcon,
  RotateCcwIcon,
  Trash2Icon,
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { useActionFeedback } from '@/hooks/useActionFeedback'
import { formatDate, useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import type { PostVersionHistory } from '../history'
import type { LocalDraft } from '../local-drafts'
import {
  formatShortVersionId,
  MAX_LOCAL_DRAFTS,
  normalizePostContent,
  type PostContent,
  type PostVersion,
  type ServerPost,
} from '../model'
import {
  listVersionDrawerAction,
  readVersionSnapshotAction,
  rollbackVersionInlineAction,
} from '../server/actions/history'
import { GitHubSourceDiff, MarkdownVisualBlockDiff } from './version-comparison'

type PostVersionsDrawerProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  serverPost: ServerPost | null
  currentContent: PostContent
  localDrafts: readonly LocalDraft[]
  activeLocalDraftId: string | null
  diffDefaultView?: 'rendered' | 'source'
  diffFoldUnchanged?: boolean
  onOpenLocalDraft: (draft: LocalDraft) => void
  onDeleteLocalDraft: (draftId: string) => void
  onExportLocalDraft: (draft: LocalDraft) => void
  onLoadContentIntoEditor: (content: PostContent) => void
  onRolledBack: (post: ServerPost) => void
}

export function PostVersionsDrawer({
  open,
  onOpenChange,
  serverPost,
  currentContent,
  localDrafts,
  activeLocalDraftId,
  diffDefaultView = 'rendered',
  diffFoldUnchanged = true,
  onOpenLocalDraft,
  onDeleteLocalDraft,
  onExportLocalDraft,
  onLoadContentIntoEditor,
  onRolledBack,
}: PostVersionsDrawerProps) {
  const { locale, t } = useI18n()
  const { notify } = useActionFeedback()
  const [history, setHistory] = useState<PostVersionHistory | null>(null)
  const [loadingList, setLoadingList] = useState(false)
  const [listError, setListError] = useState<string | null>(null)
  const [snapshots, setSnapshots] = useState<Record<string, PostVersion>>({})
  const [expandedVersionId, setExpandedVersionId] = useState<string | null>(null)
  const [expandedDraftId, setExpandedDraftId] = useState<string | null>(null)
  const [previewModeOverride, setPreviewModeOverride] = useState<'rendered' | 'source' | null>(null)
  const previewMode = previewModeOverride ?? diffDefaultView
  const [busyVersionId, setBusyVersionId] = useState<string | null>(null)
  const [pendingRollback, setPendingRollback] = useState<{ versionId: string; shortId: string; dropped: number } | null>(null)
  const [rollingBack, setRollingBack] = useState(false)

  useEffect(() => {
    if (!open || !serverPost) return
    let active = true
    void Promise.resolve().then(async () => {
      if (!active) return
      setLoadingList(true)
      setListError(null)
      try {
        const result = await listVersionDrawerAction(serverPost.id)
        if (!active) return
        if (result.status === 'success') {
          setHistory(result.value)
        } else {
          setListError(result.message)
        }
      } catch {
        if (active) setListError(t.posts.loadPublishedError)
      } finally {
        if (active) setLoadingList(false)
      }
    })
    return () => {
      active = false
    }
  }, [open, serverPost, t.posts.loadPublishedError])

  async function ensureSnapshot(versionId: string): Promise<PostVersion | null> {
    if (!serverPost) return null
    const cached = snapshots[versionId]
    if (cached) return cached

    setBusyVersionId(versionId)
    try {
      const result = await readVersionSnapshotAction(serverPost.id, versionId)
      if (result.status !== 'success') {
        notify({ status: 'error', message: result.message })
        return null
      }
      setSnapshots(prev => ({ ...prev, [versionId]: result.value }))
      return result.value
    } catch {
      notify({ status: 'error', message: t.posts.loadPublishedError })
      return null
    } finally {
      setBusyVersionId(null)
    }
  }

  async function handleToggleVersionPreview(versionId: string) {
    if (expandedVersionId === versionId) {
      setExpandedVersionId(null)
      return
    }
    const snap = await ensureSnapshot(versionId)
    if (snap) setExpandedVersionId(versionId)
  }

  async function handleLoadVersion(versionId: string) {
    const snap = await ensureSnapshot(versionId)
    if (!snap) return
    onLoadContentIntoEditor(normalizePostContent(snap))
    onOpenChange(false)
  }

  async function handleConfirmRollback() {
    if (!serverPost || !pendingRollback || rollingBack) return
    setRollingBack(true)
    try {
      const result = await rollbackVersionInlineAction(serverPost.id, {
        targetVersionId: pendingRollback.versionId,
        expectedVersionId: serverPost.currentVersionId,
        expectedWriteGeneration: serverPost.writeGeneration,
      })
      if (result.status !== 'success') {
        notify({ status: 'error', message: result.message })
        return
      }
      setPendingRollback(null)
      notify({ status: 'success', message: t.posts.rollbackSuccess })
      onRolledBack(result.value)
      onOpenChange(false)
    } catch {
      notify({ status: 'error', message: t.common.operationFailed })
    } finally {
      setRollingBack(false)
    }
  }

  const versionIds = history?.versions.map(v => v.id) ?? []

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="right" className="w-[min(94vw,36rem)] gap-0 p-0">
          <div className="space-y-1 border-b border-border px-5 py-4 pr-12">
            <SheetTitle className="flex items-center gap-2 text-base font-medium">
              <HistoryIcon className="size-4 text-muted-foreground" aria-hidden="true" />
              <span>{t.posts.versionsDrawerBtn}</span>
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              {t.posts.localDraftsHeading} ({t.posts.localDraftsCount(localDrafts.length, MAX_LOCAL_DRAFTS)})
              {history ? ` · ${t.posts.versionCountSummary(history.versions.length)}` : ''}
            </SheetDescription>
          </div>

          <div className="flex-1 space-y-6 overflow-y-auto px-5 py-4">
            {/* 1. 全局本地草稿箱（最多 5 份） */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {t.posts.localDraftsHeading}
                </h3>
                <span className="font-mono text-xs text-muted-foreground">
                  {t.posts.localDraftsCount(localDrafts.length, MAX_LOCAL_DRAFTS)}
                </span>
              </div>

              {localDrafts.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                  {t.posts.localDraftsEmpty}
                </p>
              ) : (
                <ul className="space-y-2">
                  {localDrafts.map(draft => {
                    const isActive = draft.id === activeLocalDraftId
                    const expanded = expandedDraftId === draft.id
                    return (
                      <li
                        key={draft.id}
                        className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                              <span className="truncate text-sm font-medium text-foreground">
                                {draft.content.title || t.posts.untitled}
                              </span>
                              {isActive && (
                                <Badge variant="secondary" className="text-[11px] font-normal">
                                  {t.posts.currentVersionBadge}
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {formatDate(draft.updatedAt, locale, 'short')}
                              {draft.content.date ? ` · ${draft.content.date}` : ''}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() => {
                                onOpenLocalDraft(draft)
                                onOpenChange(false)
                              }}
                            >
                              {t.posts.openDraftBtn}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t.posts.diffVisualMode}
                              onClick={() => setExpandedDraftId(expanded ? null : draft.id)}
                            >
                              <EyeIcon className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t.posts.exportDraftBtn}
                              onClick={() => onExportLocalDraft(draft)}
                            >
                              <DownloadIcon className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t.common.delete}
                              className="text-muted-foreground hover:text-destructive"
                              onClick={() => onDeleteLocalDraft(draft.id)}
                            >
                              <Trash2Icon className="size-3.5" />
                            </Button>
                          </div>
                        </div>

                        {expanded && (
                          <div className="border-t border-border/60 pt-2">
                            {previewMode === 'source' ? (
                              <GitHubSourceDiff
                                before={draft.content.body}
                                after={currentContent.body}
                                compact
                                defaultShowAllContext={!diffFoldUnchanged}
                              />
                            ) : (
                              <MarkdownVisualBlockDiff
                                before={draft.content.body}
                                after={currentContent.body}
                                defaultShowAllContext={!diffFoldUnchanged}
                              />
                            )}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            {/* 2. 服务器文章有限版本历史（最多 3 份，支持截断回退） */}
            {serverPost && (
              <section className="space-y-3 border-t border-border/70 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {t.posts.revisionHistoryTitle}
                  </h3>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="quiet"
                      size="text"
                      className="text-xs"
                      onClick={() => setPreviewModeOverride(previewMode === 'rendered' ? 'source' : 'rendered')}
                    >
                      {previewMode === 'rendered' ? t.posts.diffSourceMode : t.posts.diffVisualMode}
                    </Button>
                    <Button asChild variant="quiet" size="text" className="text-xs">
                      <Link href={routes.admin.postHistory(serverPost.id)} onClick={() => onOpenChange(false)}>
                        <span>{t.editor.openFullHistory}</span>
                        <ExternalLinkIcon className="size-3" aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </div>

                {loadingList && <p className="text-xs text-muted-foreground">{t.common.loading}</p>}
                {listError && <p role="alert" className="text-xs text-destructive">{listError}</p>}

                {history && (
                  <ol className="space-y-2">
                    {history.versions.map((version, index) => {
                      const shortId = formatShortVersionId(version.id, versionIds)
                      const isCurrent = version.id === history.post.currentVersionId
                      const expanded = expandedVersionId === version.id
                      const snap = snapshots[version.id]
                      const busy = busyVersionId === version.id

                      return (
                        <li
                          key={version.id}
                          className="space-y-2 rounded-xl border border-border/80 bg-background p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                                  {shortId}
                                </code>
                                <span className="truncate text-sm font-medium text-foreground">
                                  {version.title}
                                </span>
                                {isCurrent && (
                                  <Badge variant="secondary" className="text-[11px] font-normal">
                                    {t.posts.currentVersionBadge}
                                  </Badge>
                                )}
                              </div>
                              <p className="text-xs text-muted-foreground">
                                {formatDate(version.createdAt, locale, 'short')} · {t.posts.charCountLabel(version.charCount)}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={busy}
                                className="h-7 px-2 text-xs"
                                onClick={() => void handleToggleVersionPreview(version.id)}
                              >
                                <EyeIcon className="size-3.5" />
                                <span>{t.posts.diffVisualMode}</span>
                              </Button>
                              {!isCurrent && (
                                <>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={busy}
                                    className="h-7 px-2 text-xs"
                                    onClick={() => void handleLoadVersion(version.id)}
                                  >
                                    {t.posts.openDraftBtn}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={busy}
                                    className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                                    onClick={() =>
                                      setPendingRollback({
                                        versionId: version.id,
                                        shortId,
                                        dropped: index,
                                      })
                                    }
                                  >
                                    <RotateCcwIcon className="size-3.5" />
                                    <span>{t.posts.rollbackBtn}</span>
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>

                          {expanded && snap && (
                            <div className="border-t border-border/60 pt-2">
                              {previewMode === 'source' ? (
                                <GitHubSourceDiff
                                  before={snap.body}
                                  after={currentContent.body}
                                  compact
                                  defaultShowAllContext={!diffFoldUnchanged}
                                />
                              ) : (
                                <MarkdownVisualBlockDiff
                                  before={snap.body}
                                  after={currentContent.body}
                                  defaultShowAllContext={!diffFoldUnchanged}
                                />
                              )}
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ol>
                )}
              </section>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={pendingRollback !== null}
        onOpenChange={openState => {
          if (!openState && !rollingBack) setPendingRollback(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.posts.rollbackConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingRollback
                ? t.posts.rollbackConfirmDesc(pendingRollback.shortId, pendingRollback.dropped)
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={rollingBack}>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={rollingBack}
              onClick={event => {
                event.preventDefault()
                void handleConfirmRollback()
              }}
            >
              {rollingBack ? t.posts.rollingBackBtn : t.posts.rollbackBtn}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
