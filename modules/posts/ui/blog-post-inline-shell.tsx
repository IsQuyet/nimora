'use client'

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import Link from 'next/link'
import { ChevronLeftIcon } from 'lucide-react'
import { MobileDock, MobileDockDivider } from '@/components/layout/mobile-dock'
import { Panes } from '@/components/layout/panes'
import { Button } from '@/components/ui/button'
import { formatDate, useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { authClient } from '@/modules/auth/client'
import { isAdminViewer, type ViewerSessionShape } from '@/modules/auth/model'
import type { MarkdownHeading } from '@/modules/markdown/headings'
import { TableOfContents } from '@/modules/markdown/ui/toc'
import type { DraftPost, PostContent } from '../model'
import { readDraftAction, savePostMermaidSvgsAction } from '../server/actions/writing'
import type { InlinePostLoaderProps } from './inline-post-loader'
import {
  CopyLinkDockButton,
  InlineEditDockButton,
  InlineEditHeaderButton,
  PostActions,
} from './post-actions'
import { StickyPostHeader } from './sticky-post-header'

type BlogPostInlineShellProps = {
  postId: string
  publishedAt: string
  publishedContent: PostContent
  showDiffGutter?: boolean
  hasMissingMermaidCache?: boolean
  headings: MarkdownHeading[]
  articleSlot: ReactNode
  commentsSlot: ReactNode
  /** 桌面端右侧辅栏中的额外操作入口（如评论抽屉触发器）。 */
  commentActionSlot?: ReactNode
  /** 移动端底部 Dock 中的评论入口按钮。 */
  commentDockSlot?: ReactNode
}

type InlineLoaderComponent = ComponentType<InlinePostLoaderProps>

type InlinePhaseState =
  | { phase: 'reading' }
  | { phase: 'loading' }
  | {
      phase: 'editing'
      draft: DraftPost | null
      Loader: InlineLoaderComponent
      bodyMinHeight: number
      scrollY: number
    }

/**
 * 文章公开阅读与管理员就地编辑无缝切换外壳：
 * - 阅读态与编辑态共享完全一致的 `Panes split="reading"` 两栏架构与头部坐标（无正文上方额外工具栏）；
 * - 切入编辑态时记录原阅读正文容器高度用于首帧撑开，避免异步挂载瞬间的滚动回弹跳动；
 * - 移动端底部 Dock 提供「目录 | 评论 | 分享」统一阅读胶囊。
 */
export function BlogPostInlineShell({
  postId,
  publishedAt,
  publishedContent,
  showDiffGutter = true,
  hasMissingMermaidCache = false,
  headings,
  articleSlot,
  commentsSlot,
  commentActionSlot,
  commentDockSlot,
}: BlogPostInlineShellProps) {
  const { locale, t } = useI18n()
  const session = authClient.useSession()
  const isAdmin = isAdminViewer(session.data as ViewerSessionShape | null | undefined)
  const headerRef = useRef<HTMLElement>(null)
  const articleWrapperRef = useRef<HTMLDivElement>(null)
  const backfilledMermaidKeyRef = useRef<string | null>(null)
  const [inlineState, setInlineState] = useState<InlinePhaseState>({ phase: 'reading' })
  const [loadError, setLoadError] = useState<string | null>(null)

  // 当缺缓存的 Mermaid 文章被管理员以普通阅读态浏览时，静默按需预渲染亮/暗双版 SVG 并通过受 withAdmin 鉴权的 Action 幂等回填；
  // 普通匿名访客永不进入此分支，不发任何写请求。
  useEffect(() => {
    if (!hasMissingMermaidCache || !isAdmin || inlineState.phase !== 'reading') return
    const key = `${postId}\0${publishedContent.body}`
    if (backfilledMermaidKeyRef.current === key) return
    backfilledMermaidKeyRef.current = key

    void import('@/modules/markdown/ui/mermaid-prerender')
      .then(({ prerenderMermaidBlocks }) => prerenderMermaidBlocks(publishedContent.body))
      .then(svgs => {
        if (Object.keys(svgs).length === 0) return
        return savePostMermaidSvgsAction({ postId, svgs })
      })
      .catch(() => {
        // 静默兜底：回填失败不影响当前页面图表正常展示。
      })
  }, [hasMissingMermaidCache, inlineState.phase, isAdmin, postId, publishedContent.body])

  async function enterInlineEdit() {
    if (inlineState.phase === 'loading') return
    const savedScrollY = window.scrollY
    const measuredHeight = Math.round(articleWrapperRef.current?.getBoundingClientRect().height ?? 0)
    setLoadError(null)
    setInlineState({ phase: 'loading' })
    try {
      const [loadedModule, draftResult] = await Promise.all([
        import('./inline-post-loader'),
        readDraftAction(postId),
      ])
      if (draftResult.status !== 'success') {
        setLoadError(draftResult.message)
        setInlineState({ phase: 'reading' })
        return
      }
      setInlineState({
        phase: 'editing',
        draft: draftResult.value,
        Loader: loadedModule.InlinePostLoader,
        bodyMinHeight: measuredHeight,
        scrollY: savedScrollY,
      })
      requestAnimationFrame(() => {
        window.scrollTo({ top: savedScrollY })
      })
    } catch {
      setLoadError(t.posts.loadingInlineError)
      setInlineState({ phase: 'reading' })
    }
  }

  if (inlineState.phase === 'editing') {
    const LoadedInlinePostLoader = inlineState.Loader
    return (
      <LoadedInlinePostLoader
        postId={postId}
        initialDraft={inlineState.draft}
        publishedAt={publishedAt}
        publishedContent={publishedContent}
        showDiffGutter={showDiffGutter}
        initialBodyMinHeight={inlineState.bodyMinHeight}
        initialScrollY={inlineState.scrollY}
        onExitInline={() => setInlineState({ phase: 'reading' })}
      />
    )
  }

  const editButton = (
    <InlineEditHeaderButton
      loading={inlineState.phase === 'loading'}
      onClick={() => void enterInlineEdit()}
    />
  )

  return (
    <>
      <StickyPostHeader
        title={publishedContent.title}
        headings={headings}
        sentinelRef={headerRef}
        actions={editButton}
      />
      <Panes
        split="reading"
        side={
          <>
            {headings.length > 0 && (
              <div className="hidden md:block md:min-h-0 md:overflow-y-auto md:pb-6">
                <TableOfContents headings={headings} variant="sidebar" />
              </div>
            )}
            <div className={headings.length > 0 ? 'shrink-0 md:border-t md:pt-6' : 'shrink-0'}>
              <PostActions postId={postId} extraActions={commentActionSlot} />
            </div>
          </>
        }
      >
        <header ref={headerRef} className="mb-8 max-w-160 space-y-3">
          <Button asChild variant="quiet" size="text" className="flex w-fit gap-0.5">
            <Link href={routes.blog}>
              <ChevronLeftIcon className="-ml-1" aria-hidden="true" />
              {t.nav.writing}
            </Link>
          </Button>
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <div className="flex flex-wrap items-center gap-2">
              <time dateTime={publishedAt}>
                {formatDate(publishedAt, locale, 'long')}
              </time>
              {publishedContent.category && (
                <>
                  <span aria-hidden="true">·</span>
                  <Link
                    href={routes.searchWith(publishedContent.category, 'posts')}
                    className="rounded-full border border-border px-2.5 py-0.5 text-xs text-foreground transition-colors hover:bg-accent"
                  >
                    {publishedContent.category}
                  </Link>
                </>
              )}
            </div>
            <div className="shrink-0">{editButton}</div>
          </div>

          <h1 className="text-2xl font-medium leading-snug">
            {publishedContent.title}
          </h1>

          {publishedContent.tags.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {publishedContent.tags.map(tag => (
                <li key={tag}>
                  <Link
                    href={routes.searchWith(tag, 'posts')}
                    className="inline-block rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    #{tag}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {publishedContent.description && (
            <p className="text-muted-foreground">{publishedContent.description}</p>
          )}
          {publishedContent.coverImage && (
            <div className="mt-2 overflow-hidden rounded-xl border border-border bg-muted">
              <img
                src={publishedContent.coverImage}
                alt={publishedContent.title}
                className="max-h-96 w-full object-cover"
              />
            </div>
          )}
          {loadError && (
            <p role="alert" className="text-sm text-destructive">
              {loadError}
            </p>
          )}
        </header>

        {headings.length > 0 && (
          <div className="mb-6 max-w-160 md:hidden">
            <TableOfContents headings={headings} variant="inline" />
          </div>
        )}

        <div ref={articleWrapperRef}>{articleSlot}</div>
        {commentsSlot}
      </Panes>

      <MobileDock label={t.blog.pageDockLabel}>
        {commentDockSlot}
        {commentDockSlot && <MobileDockDivider />}
        <CopyLinkDockButton />
        <InlineEditDockButton
          loading={inlineState.phase === 'loading'}
          onClick={() => void enterInlineEdit()}
        />
      </MobileDock>
    </>
  )
}
