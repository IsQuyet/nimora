'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArchiveRestoreIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileCode2Icon,
  HistoryIcon,
  ImageIcon,
  Loader2Icon,
  RefreshCwIcon,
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
import { useActionFeedback } from '@/hooks/useActionFeedback'
import { useI18n } from '@/lib/i18n'
import { MEDIA_PATH_PREFIX, routes } from '@/lib/routes'
import { extractMermaidBlocks, hashMermaidSource, type MermaidSvgMap } from '@/modules/markdown/mermaid-static'
import { prerenderMermaidBlocks } from '@/modules/markdown/ui/mermaid-prerender'
import { samePostContent, type PostContent } from '../model'
import { deletePostAction, unpublishPostAction } from '../server/actions/lifecycle'
import { savePostMermaidSvgsAction } from '../server/actions/writing'

type AdminPostManagementRailProps = {
  postId: string
  content: PostContent
  revisionId: number | null
  hasServerDraft: boolean
  publishedContent: PostContent | null
  mermaidSvgs?: MermaidSvgMap
  onMermaidSvgsUpdated?: (svgs: MermaidSvgMap) => void
  localStatusLabel: string
  serverLabel: string
  confirmedLabel: string | null
  errorMessage: string | null
  localError: string | null
  signInRequired: boolean
  canCheckServer: boolean
  canRetryLocal: boolean
  onCheckServer: () => void
  onRetryLocal: () => void
}

function escapeYamlScalar(value: string): string {
  if (!value) return '""'
  if (/^[A-Za-z0-9._/\-\u4e00-\u9fff ]+$/.test(value) && !value.startsWith(' ') && !value.endsWith(' ')) {
    return value
  }
  return JSON.stringify(value)
}

export function buildFrontmatterPreview(postId: string, content: PostContent): string {
  const lines = [
    '---',
    'format: nimora-post/v1',
    `id: ${postId}`,
    `title: ${escapeYamlScalar(content.title)}`,
    `description: ${escapeYamlScalar(content.description)}`,
  ]
  if (content.category) lines.push(`category: ${escapeYamlScalar(content.category)}`)
  if (content.tags.length > 0) {
    lines.push('tags:')
    for (const tag of content.tags) {
      lines.push(`  - ${escapeYamlScalar(tag)}`)
    }
  }
  if (content.coverImage) lines.push(`coverImage: ${escapeYamlScalar(content.coverImage)}`)
  if (content.customPublishedAt) lines.push(`customPublishedAt: ${escapeYamlScalar(content.customPublishedAt)}`)
  lines.push('---')
  return lines.join('\n')
}

function countReferencedMedia(content: PostContent): number {
  const ids = new Set<string>()
  const pattern = new RegExp(`${MEDIA_PATH_PREFIX.replace('/', '\\/')}([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})`, 'gi')
  for (const source of [content.coverImage, content.body]) {
    if (!source) continue
    for (const match of source.matchAll(pattern)) {
      ids.add(match[1].toLowerCase())
    }
  }
  return ids.size
}

/**
 * 后台文章源码视图右侧「底层资产与生命周期管理面板」：
 * - 汇总同步状态、UUID、修订号、引用媒体、Mermaid 静态 SVG 缓存、nimora-post/v1 头信息；
 * - 集中提供完整修订历史、导出草稿/公开 .md、撤回下线与删除等底层治理入口。
 */
export function AdminPostManagementRail({
  postId,
  content,
  revisionId,
  hasServerDraft,
  publishedContent,
  mermaidSvgs,
  onMermaidSvgsUpdated,
  localStatusLabel,
  serverLabel,
  confirmedLabel,
  errorMessage,
  localError,
  signInRequired,
  canCheckServer,
  canRetryLocal,
  onCheckServer,
  onRetryLocal,
}: AdminPostManagementRailProps) {
  const router = useRouter()
  const { t } = useI18n()
  const { notify } = useActionFeedback()
  const [copiedUuid, setCopiedUuid] = useState(false)
  const [copiedFullMd, setCopiedFullMd] = useState(false)
  const [rebuildingMermaid, setRebuildingMermaid] = useState(false)
  const [pendingLifecycle, setPendingLifecycle] = useState<'unpublish' | 'delete' | null>(null)
  const [lifecycleBusy, setLifecycleBusy] = useState(false)
  const [unpublishedLocally, setUnpublishedLocally] = useState(false)

  const isPublished = Boolean(publishedContent) && !unpublishedLocally
  const stageBadge = !isPublished
    ? t.posts.statusDraft
    : samePostContent(content, publishedContent!)
      ? t.posts.statusPublished
      : t.posts.statusModified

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

  async function handleCopyUuid() {
    if (!navigator.clipboard?.writeText) return
    try {
      await navigator.clipboard.writeText(postId)
      setCopiedUuid(true)
      notify({ status: 'success', message: t.editor.copiedUuid })
      window.setTimeout(() => setCopiedUuid(false), 1800)
    } catch {
      // 忽略剪贴板不可用异常
    }
  }

  async function handleCopyFullMarkdown() {
    if (!navigator.clipboard?.writeText) return
    try {
      const fullText = `${frontmatter}\n\n${content.body}`
      await navigator.clipboard.writeText(fullText)
      setCopiedFullMd(true)
      notify({ status: 'success', message: t.editor.copiedFullMarkdown })
      window.setTimeout(() => setCopiedFullMd(false), 1800)
    } catch {
      // 忽略剪贴板不可用异常
    }
  }

  async function handleRebuildMermaidCache() {
    if (rebuildingMermaid || mermaidStats.total === 0 || !hasServerDraft) return
    setRebuildingMermaid(true)
    try {
      const svgs = await prerenderMermaidBlocks(content.body)
      const count = Object.keys(svgs).length
      if (count === 0) {
        notify({ status: 'error', message: t.editor.mermaidCacheRebuildError })
        return
      }
      const saved = await savePostMermaidSvgsAction({ postId, svgs })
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

  async function handleConfirmLifecycle() {
    if (!pendingLifecycle || lifecycleBusy) return
    setLifecycleBusy(true)
    try {
      if (pendingLifecycle === 'unpublish') {
        const result = await unpublishPostAction(postId)
        if (result.status !== 'success') {
          notify({ status: 'error', message: result.message })
          return
        }
        setUnpublishedLocally(true)
        setPendingLifecycle(null)
        notify({ status: 'success', message: t.posts.unpublishSuccess })
        router.refresh()
        return
      }
      const result = await deletePostAction(postId)
      if (result.status !== 'success') {
        notify({ status: 'error', message: result.message })
        return
      }
      setPendingLifecycle(null)
      notify({ status: 'success', message: t.posts.deleteSuccess })
      router.push(routes.admin.posts)
      router.refresh()
    } catch {
      notify({
        status: 'error',
        message: t.common.operationFailed,
      })
    } finally {
      setLifecycleBusy(false)
    }
  }

  return (
    <>
      <aside aria-label={t.editor.managementPanelTitle} className="space-y-5 pb-20 text-sm">
        {/* 1. 同步与保存状态 */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium text-muted-foreground">{t.editor.managementPanelTitle}</h2>
            <Badge variant={isPublished ? 'secondary' : 'outline'} className="font-normal">
              {stageBadge}
            </Badge>
          </div>
          <div aria-label={t.posts.savingStatusLabel} aria-live="polite" className="space-y-1 text-xs text-muted-foreground">
            <p>{localStatusLabel}</p>
            <p>{serverLabel}</p>
            {confirmedLabel && (
              <p role="status" className="font-medium text-foreground">
                {confirmedLabel}
              </p>
            )}
          </div>
          {(errorMessage || localError) && (
            <p role="alert" className="text-xs text-destructive">
              {errorMessage}
              {errorMessage && localError ? ' ' : ''}
              {localError}
            </p>
          )}
          {signInRequired && (
            <a
              href={routes.admin.login}
              target="_blank"
              rel="noopener noreferrer"
              className="block w-fit text-xs underline underline-offset-4"
            >
              {t.posts.signInNewTab}
            </a>
          )}
          {canCheckServer && (
            <Button type="button" variant="link" size="text" className="flex text-xs" onClick={onCheckServer}>
              <RefreshCwIcon />
              {t.posts.checkServerDraft}
            </Button>
          )}
          {canRetryLocal && (
            <Button type="button" variant="link" size="text" className="flex text-xs" onClick={onRetryLocal}>
              <RotateCcwIcon />
              {t.posts.retryLocalRecovery}
            </Button>
          )}
        </section>

        {/* 2. 身份、资产与底层诊断 */}
        <section className="space-y-3 border-t border-border/70 pt-4 text-xs">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-muted-foreground">
              <span>{t.editor.postIdLabel}</span>
              <span className="font-mono tabular-nums">
                {revisionId !== null ? t.posts.revisionNumber(revisionId) : t.posts.statusDraft} · {t.posts.charCountLabel(charCount)}
              </span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border border-border/70 bg-muted/40 px-2.5 py-1.5">
              <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-foreground/85">{postId}</code>
              <Button
                type="button"
                variant="quiet"
                size="icon-sm"
                aria-label={copiedUuid ? t.editor.copiedUuid : t.editor.copyUuid}
                title={copiedUuid ? t.editor.copiedUuid : t.editor.copyUuid}
                onClick={() => void handleCopyUuid()}
                className="size-6 shrink-0"
              >
                {copiedUuid ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
              </Button>
            </div>
          </div>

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
            {mermaidStats.total > 0 && hasServerDraft && (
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

        {/* 3. 文件交换与生命周期治理 */}
        {hasServerDraft && (
          <section className="space-y-2 border-t border-border/70 pt-4 text-xs">
            <h3 className="font-medium text-muted-foreground">{t.editor.lifecycleSectionLabel}</h3>
            <div className="flex flex-col items-start gap-2">
              <Button asChild variant="quiet" size="text" className="text-xs">
                <Link href={routes.admin.postHistory(postId)}>
                  <HistoryIcon />
                  {t.editor.openFullHistory}
                </Link>
              </Button>
              <Button asChild variant="quiet" size="text" className="text-xs">
                <a href={routes.admin.postExport(postId)}>
                  <DownloadIcon />
                  {t.editor.exportDraftFile}
                </a>
              </Button>
              {isPublished && (
                <>
                  <Button asChild variant="quiet" size="text" className="text-xs">
                    <a href={`${routes.admin.postExport(postId)}?stage=published`}>
                      <DownloadIcon />
                      {t.editor.exportPublishedFile}
                    </a>
                  </Button>
                  <Button asChild variant="quiet" size="text" className="text-xs">
                    <Link href={routes.post(postId)}>
                      <ExternalLinkIcon />
                      {t.posts.viewPublished}
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    variant="quiet"
                    size="text"
                    className="text-xs"
                    onClick={() => setPendingLifecycle('unpublish')}
                  >
                    <ArchiveRestoreIcon />
                    {t.posts.unpublishBtn}
                  </Button>
                </>
              )}
              <Button
                type="button"
                variant="quiet"
                size="text"
                className="text-xs text-destructive hover:text-destructive"
                onClick={() => setPendingLifecycle('delete')}
              >
                <Trash2Icon />
                {t.posts.deletePostBtn}
              </Button>
            </div>
          </section>
        )}
      </aside>

      <AlertDialog
        open={pendingLifecycle !== null}
        onOpenChange={open => {
          if (!open && !lifecycleBusy) setPendingLifecycle(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingLifecycle === 'unpublish' ? t.posts.unpublishConfirmTitle : t.posts.deletePostConfirmTitle}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingLifecycle === 'unpublish'
                ? t.posts.unpublishConfirmBody(content.title || t.posts.untitled)
                : t.posts.deletePostConfirmBody(content.title || t.posts.untitled)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={lifecycleBusy}>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              disabled={lifecycleBusy}
              variant={pendingLifecycle === 'delete' ? 'destructive' : 'default'}
              onClick={event => {
                event.preventDefault()
                void handleConfirmLifecycle()
              }}
            >
              {pendingLifecycle === 'unpublish'
                ? lifecycleBusy
                  ? t.posts.unpublishingBtn
                  : t.posts.unpublishBtn
                : lifecycleBusy
                  ? t.posts.deletingPostBtn
                  : t.posts.deletePostBtn}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
