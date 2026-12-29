'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  EyeIcon,
  EyeOffIcon,
  FileCode2Icon,
  HistoryIcon,
  ImageIcon,
  Loader2Icon,
  RefreshCwIcon,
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
import { useActionFeedback } from '@/hooks/useActionFeedback'
import { useI18n } from '@/lib/i18n'
import { MEDIA_PATH_PREFIX, routes } from '@/lib/routes'
import { extractMermaidBlocks, hashMermaidSource, type MermaidSvgMap } from '@/modules/markdown/mermaid-static'
import { prerenderMermaidBlocks } from '@/modules/markdown/ui/mermaid-prerender'
import { formatShortVersionId, type PostContent, type PostVisibility, type ServerPost } from '../model'
import { deletePostAction, setPostVisibilityAction } from '../server/actions/lifecycle'
import { savePostMermaidSvgsAction } from '../server/actions/writing'

type AdminPostManagementRailProps = {
  postId: string | null
  content: PostContent
  serverPost: ServerPost | null
  mermaidSvgs?: MermaidSvgMap
  onMermaidSvgsUpdated?: (svgs: MermaidSvgMap) => void
  onVisibilityChanged?: (visibility: PostVisibility, date: string | null) => void
  statusText: string
  errorMessage: string | null
}

function escapeYamlScalar(value: string): string {
  if (!value) return '""'
  if (/^[A-Za-z0-9._/\-\u4e00-\u9fff ]+$/.test(value) && !value.startsWith(' ') && !value.endsWith(' ')) {
    return value
  }
  return JSON.stringify(value)
}

export function buildFrontmatterPreview(postId: string | null, content: PostContent): string {
  const lines = ['---']
  if (postId) {
    lines.push('format: nimora-post/v2')
    lines.push(`id: ${postId}`)
  }
  lines.push(`title: ${escapeYamlScalar(content.title)}`)
  if (content.date) lines.push(`date: ${escapeYamlScalar(content.date)}`)
  if (content.category) lines.push(`category: ${escapeYamlScalar(content.category)}`)
  if (content.tags.length > 0) {
    lines.push('tags:')
    for (const tag of content.tags) {
      lines.push(`  - ${escapeYamlScalar(tag)}`)
    }
  }
  if (content.coverImage) lines.push(`coverImage: ${escapeYamlScalar(content.coverImage)}`)
  lines.push('---')
  return lines.join('\n')
}

function countReferencedMedia(content: PostContent): number {
  const ids = new Set<string>()
  const pattern = new RegExp(
    `${MEDIA_PATH_PREFIX.replace('/', '\\/')}([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})`,
    'gi',
  )
  for (const source of [content.coverImage, content.body]) {
    if (!source) continue
    for (const match of source.matchAll(pattern)) {
      ids.add(match[1].toLowerCase())
    }
  }
  return ids.size
}

export function AdminPostManagementRail({
  postId,
  content,
  serverPost,
  mermaidSvgs,
  onMermaidSvgsUpdated,
  onVisibilityChanged,
  statusText,
  errorMessage,
}: AdminPostManagementRailProps) {
  const router = useRouter()
  const { t } = useI18n()
  const { notify } = useActionFeedback()
  const [copiedUuid, setCopiedUuid] = useState(false)
  const [copiedFullMd, setCopiedFullMd] = useState(false)
  const [rebuildingMermaid, setRebuildingMermaid] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const mediaRefCount = useMemo(() => countReferencedMedia(content), [content])
  const mermaidStats = useMemo(() => {
    const blocks = extractMermaidBlocks(content.body)
    if (blocks.length === 0) return { total: 0, cached: 0 }
    let cached = 0
    for (const block of blocks) {
      if (mermaidSvgs?.[hashMermaidSource(block)]) cached += 1
    }
    return { total: blocks.length, cached }
  }, [content.body, mermaidSvgs])

  const frontmatter = useMemo(() => buildFrontmatterPreview(postId, content), [content, postId])
  const charCount = content.body.length
  const isPublic = serverPost?.visibility === 'public'

  async function handleCopyUuid() {
    if (!postId || !navigator.clipboard?.writeText) return
    try {
      await navigator.clipboard.writeText(postId)
      setCopiedUuid(true)
      notify({ status: 'success', message: t.editor.copiedUuid })
      window.setTimeout(() => setCopiedUuid(false), 1800)
    } catch {}
  }

  async function handleCopyFullMarkdown() {
    if (!navigator.clipboard?.writeText) return
    try {
      const heading = content.title.trim() ? `# ${content.title.trim()}\n\n` : ''
      const fullText = `${frontmatter}\n\n${heading}${content.body}`
      await navigator.clipboard.writeText(fullText)
      setCopiedFullMd(true)
      notify({ status: 'success', message: t.editor.copiedFullMarkdown })
      window.setTimeout(() => setCopiedFullMd(false), 1800)
    } catch {}
  }

  async function handleRebuildMermaidCache() {
    if (!serverPost || rebuildingMermaid || mermaidStats.total === 0) return
    setRebuildingMermaid(true)
    try {
      const svgs = await prerenderMermaidBlocks(content.body)
      if (Object.keys(svgs).length === 0) {
        notify({ status: 'error', message: t.editor.mermaidCacheRebuildError })
        return
      }
      const saved = await savePostMermaidSvgsAction({ postId: serverPost.id, svgs })
      if (saved.status !== 'success') {
        notify({ status: 'error', message: saved.message })
        return
      }
      onMermaidSvgsUpdated?.(svgs)
      notify({ status: 'success', message: t.editor.mermaidCacheRebuilt(saved.saved) })
      router.refresh()
    } catch {
      notify({ status: 'error', message: t.editor.mermaidCacheRebuildError })
    } finally {
      setRebuildingMermaid(false)
    }
  }

  async function handleToggleVisibility() {
    if (!serverPost || busy) return
    const next: PostVisibility = serverPost.visibility === 'public' ? 'private' : 'public'
    setBusy(true)
    try {
      const result = await setPostVisibilityAction(serverPost.id, next)
      if (result.status !== 'success') {
        notify({ status: 'error', message: result.message })
        return
      }
      onVisibilityChanged?.(result.visibility, result.date)
      notify({
        status: 'success',
        message: result.visibility === 'public' ? t.posts.visibilityUpdatedPublic : t.posts.visibilityUpdatedPrivate,
      })
      router.refresh()
    } catch {
      notify({ status: 'error', message: t.common.operationFailed })
    } finally {
      setBusy(false)
    }
  }

  async function handleConfirmDelete() {
    if (!serverPost || busy) return
    setBusy(true)
    try {
      const result = await deletePostAction(serverPost.id)
      if (result.status !== 'success') {
        notify({ status: 'error', message: result.message })
        return
      }
      setDeleteOpen(false)
      notify({ status: 'success', message: t.posts.deleteSuccess })
      router.push(routes.admin.posts)
      router.refresh()
    } catch {
      notify({ status: 'error', message: t.common.operationFailed })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <aside aria-label={t.editor.managementPanelTitle} className="space-y-5 pb-20 text-sm">
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium text-muted-foreground">{t.editor.managementPanelTitle}</h2>
            {serverPost && (
              <Badge variant={isPublic ? 'secondary' : 'outline'} className="font-normal">
                {isPublic ? t.posts.visibilityPublic : t.posts.visibilityPrivate}
              </Badge>
            )}
          </div>
          <div aria-label={t.posts.savingStatusLabel} aria-live="polite" className="space-y-1 text-xs text-muted-foreground">
            <p>{statusText}</p>
          </div>
          {errorMessage && (
            <p role="alert" className="text-xs text-destructive">
              {errorMessage}
            </p>
          )}
        </section>

        <section className="space-y-3 border-t border-border/70 pt-4 text-xs">
          {postId && (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-muted-foreground">
                <span>{t.editor.postIdLabel}</span>
                <span className="font-mono tabular-nums">
                  {serverPost ? formatShortVersionId(serverPost.currentVersionId) : 'local'} · {t.posts.charCountLabel(charCount)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 rounded-lg border border-border/70 bg-muted/40 px-2.5 py-1.5">
                <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-foreground/85">{postId}</code>
                <Button
                  type="button"
                  variant="quiet"
                  size="icon-sm"
                  aria-label={copiedUuid ? t.editor.copiedUuid : t.editor.copyUuid}
                  onClick={() => void handleCopyUuid()}
                  className="size-6 shrink-0"
                >
                  {copiedUuid ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
                </Button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <ImageIcon className="size-3.5" aria-hidden="true" />
              {t.editor.mediaRefsLabel}
            </span>
            <Link href={routes.admin.media} className="text-foreground underline-offset-4 hover:underline">
              {t.editor.mediaRefsCount(mediaRefCount)}
            </Link>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-muted-foreground">
              <span>{t.editor.mermaidCacheLabel}</span>
              <span className="font-mono text-foreground/90 tabular-nums">
                {mermaidStats.total === 0
                  ? t.editor.mermaidCacheEmpty
                  : t.editor.mermaidCacheSummary(mermaidStats.cached, mermaidStats.total)}
              </span>
            </div>
            {mermaidStats.total > 0 && serverPost && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={rebuildingMermaid}
                onClick={() => void handleRebuildMermaidCache()}
                className="h-7 w-full text-xs"
              >
                {rebuildingMermaid ? <Loader2Icon className="size-3.5 animate-spin" /> : <RefreshCwIcon className="size-3.5" />}
                <span>{rebuildingMermaid ? t.editor.rebuildingMermaidCache : t.editor.rebuildMermaidCache}</span>
              </Button>
            )}
          </div>

          <details className="rounded-lg border border-border/70 bg-muted/30 px-2.5 py-2">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-foreground/90 [&::-webkit-details-marker]:hidden">
              <span className="inline-flex items-center gap-1.5">
                <FileCode2Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                {t.editor.frontmatterLabel}
              </span>
              <span className="text-[11px] font-normal text-muted-foreground">YAML</span>
            </summary>
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md bg-background/80 p-2 font-mono text-[11px] leading-5 text-muted-foreground">
              {frontmatter}
            </pre>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleCopyFullMarkdown()}
              className="mt-2 h-7 w-full text-xs"
            >
              {copiedFullMd ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
              <span>{copiedFullMd ? t.editor.copiedFullMarkdown : t.editor.copyFullMarkdown}</span>
            </Button>
          </details>
        </section>

        {serverPost && (
          <section className="space-y-2 border-t border-border/70 pt-4 text-xs">
            <h3 className="font-medium text-muted-foreground">{t.editor.lifecycleSectionLabel}</h3>
            <div className="flex flex-col items-start gap-2">
              <Button asChild variant="quiet" size="text" className="text-xs">
                <Link href={routes.admin.postHistory(serverPost.id)}>
                  <HistoryIcon />
                  {t.editor.openFullHistory}
                </Link>
              </Button>
              <Button asChild variant="quiet" size="text" className="text-xs">
                <a href={routes.admin.postExport(serverPost.id)}>
                  <DownloadIcon />
                  {t.common.export}
                </a>
              </Button>
              {isPublic && (
                <Button asChild variant="quiet" size="text" className="text-xs">
                  <Link href={routes.post(serverPost.id)}>
                    <ExternalLinkIcon />
                    {t.posts.viewPublished}
                  </Link>
                </Button>
              )}
              <Button
                type="button"
                variant="quiet"
                size="text"
                disabled={busy}
                className="text-xs"
                onClick={() => void handleToggleVisibility()}
              >
                {isPublic ? <EyeOffIcon /> : <EyeIcon />}
                {isPublic ? t.posts.makePrivateBtn : t.posts.makePublicBtn}
              </Button>
              <Button
                type="button"
                variant="quiet"
                size="text"
                disabled={busy}
                className="text-xs text-destructive hover:text-destructive"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2Icon />
                {t.posts.deletePostBtn}
              </Button>
            </div>
          </section>
        )}
      </aside>

      <AlertDialog
        open={deleteOpen}
        onOpenChange={open => {
          if (!open && !busy) setDeleteOpen(false)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.posts.deletePostConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {t.posts.deletePostConfirmBody(content.title || t.posts.untitled)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              variant="destructive"
              onClick={event => {
                event.preventDefault()
                void handleConfirmDelete()
              }}
            >
              {busy ? t.posts.deletingPostBtn : t.posts.deletePostBtn}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
