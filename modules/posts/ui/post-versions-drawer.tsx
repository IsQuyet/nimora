'use client'

import { useEffect, useState } from 'react'
import { CheckIcon, DownloadIcon, ExternalLinkIcon, EyeIcon, FileTextIcon, HistoryIcon, RotateCcwIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet'
import { formatDate, useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { countBodyCharacters } from '@/lib/text-diff'
import type { PostRevisionHistory, PostRevisionSummary } from '../history'
import { samePostContent, type DraftPost, type PostContent, type PostRevision } from '../model'
import {
  listRevisionDrawerAction,
  readRevisionSnapshotAction,
} from '../server/actions/history'
import type { RecoveryCopy } from '../writing'
import { GitHubSourceDiff, MarkdownVisualBlockDiff } from './version-comparison'

type PostVersionsDrawerProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  postId: string
  hasRemote: boolean
  currentContent?: PostContent
  serverDraft?: DraftPost | null
  showServerDraft?: boolean
  localCopies: readonly RecoveryCopy[]
  onRecoverLocal: (copy: RecoveryCopy) => void
  onDeleteLocal: (sessionId: string) => void
  onLoadRevision: (content: PostContent) => void
}

function contentFromFields(source: PostContent): PostContent {
  return {
    title: source.title,
    description: source.description,
    body: source.body,
    category: source.category,
    tags: [...source.tags],
    coverImage: source.coverImage,
    customPublishedAt: source.customPublishedAt,
  }
}

export function PostVersionsDrawer({
  open,
  onOpenChange,
  postId,
  hasRemote,
  currentContent,
  serverDraft = null,
  showServerDraft = false,
  localCopies,
  onRecoverLocal,
  onDeleteLocal,
  onLoadRevision,
}: PostVersionsDrawerProps) {
  const { locale, t } = useI18n()
  const [history, setHistory] = useState<PostRevisionHistory | null>(null)
  const [loadingList, setLoadingList] = useState(false)
  const [listError, setListError] = useState<string | null>(null)
  const [snapshots, setSnapshots] = useState<Record<number, PostRevision>>({})
  const [expandedRevisionId, setExpandedRevisionId] = useState<number | null>(null)
  const [previewMode, setPreviewMode] = useState<'visual' | 'source' | 'raw'>('visual')
  const [busyRevisionId, setBusyRevisionId] = useState<number | null>(null)
  const [revisionError, setRevisionError] = useState<string | null>(null)

  const sourceLabels: Record<PostRevisionSummary['source'], string> = {
    create: t.posts.sourceCreate,
    save: t.posts.sourceSave,
    publish: t.posts.sourcePublish,
    import: t.posts.sourceImport,
    restore: t.posts.sourceRestore,
    migration: t.posts.sourceMigration,
  }

  useEffect(() => {
    if (!open || !hasRemote) return
    let active = true
    void Promise.resolve().then(async () => {
      if (!active) return
      setLoadingList(true)
      setListError(null)
      try {
        const result = await listRevisionDrawerAction(postId)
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
  }, [hasRemote, open, postId, t.posts.loadPublishedError])

  async function ensureSnapshot(revisionId: number): Promise<PostRevision | null> {
    const cached = snapshots[revisionId]
    if (cached) return cached

    setBusyRevisionId(revisionId)
    setRevisionError(null)
    try {
      const result = await readRevisionSnapshotAction(postId, revisionId)
      if (result.status !== 'success') {
        setRevisionError(result.message)
        return null
      }
      setSnapshots(prev => ({ ...prev, [revisionId]: result.value }))
      return result.value
    } catch {
      setRevisionError(t.posts.loadPublishedError)
      return null
    } finally {
      setBusyRevisionId(null)
    }
  }

  async function handleTogglePreview(revisionId: number) {
    if (expandedRevisionId === revisionId) {
      setExpandedRevisionId(null)
      return
    }
    const snapshot = await ensureSnapshot(revisionId)
    if (snapshot) {
      setExpandedRevisionId(revisionId)
    }
  }

  async function handleApplyRevision(revisionId: number) {
    const snapshot = await ensureSnapshot(revisionId)
    if (!snapshot) return
    onLoadRevision(contentFromFields(snapshot))
    onOpenChange(false)
  }

  const displayServerDraft =
    showServerDraft &&
    serverDraft &&
    (!currentContent || !samePostContent(serverDraft, currentContent))
      ? serverDraft
      : null

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-[min(94vw,34rem)] gap-0 p-0"
      >
        <div className="space-y-1 border-b border-border px-4 py-3.5 pr-12 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <SheetTitle className="h-auto px-0 text-base">
              {t.posts.versionsDrawerTitle}
            </SheetTitle>
            {currentContent && (
              <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-mono text-muted-foreground tabular-nums">
                {t.posts.charCountLabel(countBodyCharacters(currentContent.body))}
              </span>
            )}
          </div>
          <SheetDescription className="text-xs text-muted-foreground">
            {t.posts.versionsDrawerDesc}
          </SheetDescription>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-4 sm:px-5">
            {displayServerDraft && (
              <section aria-label={t.posts.serverDraftSection} className="space-y-3">
                <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <FileTextIcon className="size-3.5" />
                  <span>{t.posts.serverDraftSection}</span>
                </h3>
                <div className="space-y-2.5 rounded-lg border border-border bg-background/60 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-foreground">
                          {t.posts.serverDraftBadge}
                        </span>
                        <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                          {t.posts.revisionNumber(displayServerDraft.revisionId)}
                        </span>
                        <span className="text-sm font-medium text-foreground">
                          {displayServerDraft.title || t.posts.untitledDraft}
                        </span>
                      </div>
                      <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <time dateTime={displayServerDraft.updatedAt}>
                          {formatDate(displayServerDraft.updatedAt, locale, 'short')}
                        </time>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {t.posts.charCountLabel(countBodyCharacters(displayServerDraft.body))}
                        </span>
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        onLoadRevision(contentFromFields(displayServerDraft))
                        onOpenChange(false)
                      }}
                    >
                      <CheckIcon />
                      {t.posts.loadServerDraftBtn}
                    </Button>
                  </div>
                  {currentContent && (
                    <details>
                      <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                        {t.posts.previewRevisionBtn}
                      </summary>
                      <div className="mt-2 space-y-2 rounded-md border border-border bg-muted/20 p-2.5">
                        <div className="flex justify-end">
                          <div className="inline-flex items-center rounded-full border border-border bg-background/80 p-0.5">
                            <Button
                              type="button"
                              size="sm"
                              variant={previewMode === 'visual' ? 'default' : 'ghost'}
                              aria-pressed={previewMode === 'visual'}
                              onClick={() => setPreviewMode('visual')}
                              className="h-6 px-2 text-[11px]"
                            >
                              {t.posts.diffVisualMode}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant={previewMode === 'source' ? 'default' : 'ghost'}
                              aria-pressed={previewMode === 'source'}
                              onClick={() => setPreviewMode('source')}
                              className="h-6 px-2 text-[11px]"
                            >
                              {t.posts.diffSourceMode}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant={previewMode === 'raw' ? 'default' : 'ghost'}
                              aria-pressed={previewMode === 'raw'}
                              onClick={() => setPreviewMode('raw')}
                              className="h-6 px-2 text-[11px]"
                            >
                              {t.posts.diffRawFallback}
                            </Button>
                          </div>
                        </div>
                        {previewMode === 'visual' ? (
                          <div className="max-h-56 overflow-y-auto pr-1">
                            <MarkdownVisualBlockDiff
                              before={currentContent.body}
                              after={displayServerDraft.body}
                              compact
                            />
                          </div>
                        ) : previewMode === 'source' ? (
                          <div className="max-h-56 overflow-y-auto pr-1">
                            <GitHubSourceDiff
                              before={currentContent.body}
                              after={displayServerDraft.body}
                              compact
                              unifiedOnly
                            />
                          </div>
                        ) : (
                          <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-muted/40 p-2 text-xs">
                            {displayServerDraft.body || t.posts.noBody}
                          </pre>
                        )}
                      </div>
                    </details>
                  )}
                </div>
              </section>
            )}

            <section aria-label={t.posts.localDraftsSection} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <FileTextIcon className="size-3.5" />
                  <span>{t.posts.localDraftsSection}</span>
                </h3>
              </div>
              {localCopies.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
                  {t.posts.noLocalDrafts}
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {localCopies.map(copy => (
                    <li
                      key={copy.sessionId}
                      className="space-y-2.5 rounded-lg border border-border bg-background/60 p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                              {t.posts.localDraftBadge}
                            </span>
                            <span className="text-sm font-medium text-foreground">
                              {copy.content.title || t.posts.untitledDraft}
                            </span>
                          </div>
                          <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <time dateTime={copy.updatedAt}>
                              {formatDate(copy.updatedAt, locale, 'short')}
                            </time>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {t.posts.charCountLabel(countBodyCharacters(copy.content.body))}
                            </span>
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              onRecoverLocal(copy)
                              onOpenChange(false)
                            }}
                          >
                            <RotateCcwIcon />
                            {t.posts.loadLocalDraftBtn}
                          </Button>
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            aria-label={t.posts.deleteLocalCopy}
                            title={t.posts.deleteLocalCopy}
                            onClick={() => onDeleteLocal(copy.sessionId)}
                          >
                            <Trash2Icon className="text-muted-foreground" />
                          </Button>
                        </div>
                      </div>
                      <details>
                        <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                          {t.posts.reviewLocalText}
                        </summary>
                        <pre className="mt-2 max-h-36 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-muted/40 p-2.5 text-xs">
                          {copy.content.body || t.posts.noBody}
                        </pre>
                      </details>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-label={t.posts.serverRevisionsSection} className="space-y-3 border-t border-border pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <HistoryIcon className="size-3.5" />
                  <span>{t.posts.serverRevisionsSection}</span>
                </h3>
                {hasRemote && (
                  <div className="flex items-center gap-3">
                    <a
                      href={routes.admin.postExport(postId)}
                      download
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
                    >
                      <DownloadIcon className="size-3.5" aria-hidden="true" />
                      <span>{t.posts.downloadSavedDraft}</span>
                    </a>
                    <a
                      href={routes.admin.postHistory(postId)}
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
                    >
                      <span>{t.posts.openFullHistoryPage}</span>
                      <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
                    </a>
                  </div>
                )}
              </div>

              {!hasRemote ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
                  {t.posts.noServerRevisions}
                </p>
              ) : loadingList ? (
                <p className="text-xs text-muted-foreground">{t.posts.loadingRevisions}</p>
              ) : listError ? (
                <p role="alert" className="text-xs text-destructive">{listError}</p>
              ) : !history || history.revisions.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
                  {t.posts.noServerRevisions}
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {history.revisions.map(rev => {
                    const isDraft = rev.id === history.draft.revisionId
                    const isPublished = rev.id === history.published?.revisionId
                    const preview = snapshots[rev.id]
                    const expanded = expandedRevisionId === rev.id
                    const busy = busyRevisionId === rev.id

                    return (
                      <li
                        key={rev.id}
                        className={
                          expanded
                            ? 'space-y-2 rounded-lg border border-foreground/40 bg-accent/30 p-3 transition-colors'
                            : 'space-y-2 rounded-lg border border-border bg-background/60 p-3 transition-colors'
                        }
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium text-foreground">
                                {t.posts.revisionNumber(rev.id)}
                              </span>
                              {isDraft && (
                                <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-foreground">
                                  {t.posts.lastSavedRevision}
                                </span>
                              )}
                              {isPublished && (
                                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-foreground">
                                  {t.posts.currentlyPublishedRevision}
                                </span>
                              )}
                              <span className="text-sm font-medium text-foreground">
                                {rev.title || t.posts.untitled}
                              </span>
                            </div>
                            <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground sm:text-sm">
                              <span>{sourceLabels[rev.source]}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-xs tabular-nums">
                                {t.posts.charCountLabel(rev.charCount)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <time dateTime={rev.createdAt}>
                                {formatDate(rev.createdAt, locale, 'short')}
                              </time>
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              aria-pressed={expanded}
                              aria-expanded={expanded}
                              onClick={() => void handleTogglePreview(rev.id)}
                            >
                              <EyeIcon />
                              {t.posts.previewRevisionBtn}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => void handleApplyRevision(rev.id)}
                            >
                              <CheckIcon />
                              {t.posts.applyRevisionBtn}
                            </Button>
                          </div>
                        </div>

                        {expanded && preview && (
                          <div className="space-y-2 rounded-md border border-border bg-background/80 p-3">
                            {currentContent && (
                              <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                                <span className="text-xs text-muted-foreground">
                                  {preview.title !== currentContent.title
                                    ? `${t.posts.fieldTitle}: ${currentContent.title || t.posts.untitled} → ${preview.title || t.posts.untitled}`
                                    : t.posts.comparisonSectionLabel}
                                </span>
                                <div className="inline-flex items-center rounded-full border border-border bg-muted/40 p-0.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={previewMode === 'visual' ? 'default' : 'ghost'}
                                    aria-pressed={previewMode === 'visual'}
                                    onClick={() => setPreviewMode('visual')}
                                    className="h-6 px-2 text-[11px]"
                                  >
                                    {t.posts.diffVisualMode}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={previewMode === 'source' ? 'default' : 'ghost'}
                                    aria-pressed={previewMode === 'source'}
                                    onClick={() => setPreviewMode('source')}
                                    className="h-6 px-2 text-[11px]"
                                  >
                                    {t.posts.diffSourceMode}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={previewMode === 'raw' ? 'default' : 'ghost'}
                                    aria-pressed={previewMode === 'raw'}
                                    onClick={() => setPreviewMode('raw')}
                                    className="h-6 px-2 text-[11px]"
                                  >
                                    {t.posts.diffRawFallback}
                                  </Button>
                                </div>
                              </div>
                            )}
                            {currentContent && previewMode === 'visual' ? (
                              <div className="max-h-64 overflow-y-auto pr-1">
                                <MarkdownVisualBlockDiff
                                  before={currentContent.body}
                                  after={preview.body}
                                  compact
                                />
                              </div>
                            ) : currentContent && previewMode === 'source' ? (
                              <div className="max-h-64 overflow-y-auto pr-1">
                                <GitHubSourceDiff
                                  before={currentContent.body}
                                  after={preview.body}
                                  compact
                                  unifiedOnly
                                />
                              </div>
                            ) : (
                              <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-muted/40 p-2.5 text-xs">
                                {preview.body || t.posts.noBody}
                              </pre>
                            )}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
              {revisionError && (
                <p role="alert" className="text-xs text-destructive">{revisionError}</p>
              )}
            </section>
          </div>
      </SheetContent>
    </Sheet>
  )
}
