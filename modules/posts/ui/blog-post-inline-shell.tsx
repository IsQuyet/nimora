'use client'

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react'
import Link from 'next/link'
import { ChevronLeftIcon } from 'lucide-react'
import { FloatingDock, FloatingDockDivider } from '@/components/layout/floating-dock'
import { Panes } from '@/components/layout/panes'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { formatDate, useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { authClient } from '@/modules/auth/client'
import { isAdminViewer, type ViewerSessionShape } from '@/modules/auth/model'
import type { MarkdownHeading } from '@/modules/markdown/headings'
import type { MermaidSvgMap } from '@/modules/markdown/mermaid-static'
import { HEADINGS_LAYOUT_EVENT, TableOfContents } from '@/modules/markdown/ui/toc'
import type { DraftPost, PostContent } from '../model'
import {
  readDraftAction,
  readPostMermaidSvgsAction,
  savePostMermaidSvgsAction,
} from '../server/actions/writing'
import type { InlinePostLoaderProps } from './inline-post-loader'
import { CopyLinkDockButton, InlineEditDockButton } from './post-actions'
import { StickyPostHeader } from './sticky-post-header'

type BlogPostInlineShellProps = {
  postId: string
  publishedAt: string
  publishedContent: PostContent
  showDiffGutter?: boolean
  hasMissingMermaidCache?: boolean
  headings: MarkdownHeading[]
  articleSlot: ReactNode
  /** 全端底部悬浮胶囊中的评论抽屉入口按钮。 */
  commentDockSlot?: ReactNode
}

type InlineLoaderComponent = ComponentType<InlinePostLoaderProps>

type InlinePhaseState =
  | { phase: 'reading' }
  | { phase: 'loading' }
  | {
      phase: 'editing'
      ready: boolean
      draft: DraftPost | null
      mermaidSvgs: MermaidSvgMap
      Loader: InlineLoaderComponent
      bodyMinHeight: number
      scrollY: number
    }

const SHIKI_WARMUP_TIMEOUT_MS = 350
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/**
 * 文章公开阅读与管理员就地编辑无缝切换外壳：
 * - 非管理员访客永远停留在纯阅读分支，不下载任何编辑器分包或额外载荷；
 * - 主栏（标题 + 正文）、吸顶章节栏与右侧目录栏在阅读态与就地编辑态 100% 保持同构静态，零按钮侵入；
 * - 全部页面级操作统一收口至全端底部居中悬浮胶囊（桌面与移动同一心智），切换模式仅在悬浮层原地变形；
 * - 切入编辑态采用双缓冲预挂载 + Mermaid/Shiki 预热 + `useLayoutEffect` 同步锁滚动位，消除白屏闪空与滚动跳变。
 */
export function BlogPostInlineShell({
  postId,
  publishedAt,
  publishedContent,
  showDiffGutter = true,
  hasMissingMermaidCache = false,
  headings,
  articleSlot,
  commentDockSlot,
}: BlogPostInlineShellProps) {
  const { locale, t } = useI18n()
  const session = authClient.useSession()
  const isAdmin = isAdminViewer(session.data as ViewerSessionShape | null | undefined)
  const headerRef = useRef<HTMLElement>(null)
  const articleWrapperRef = useRef<HTMLDivElement>(null)
  const backfilledMermaidKeyRef = useRef<string | null>(null)
  const pendingScrollRestoreRef = useRef<number | null>(null)
  const [inlineState, setInlineState] = useState<InlinePhaseState>({ phase: 'reading' })
  const [loadError, setLoadError] = useState<string | null>(null)

  const isEditingVisible = inlineState.phase === 'editing' && inlineState.ready

  // 在浏览器绘制之前同步恢复滚动坐标并广播章节布局事件，避免阅读态与就地编辑态互切时出现滚动回弹或吸顶栏滞后。
  useIsomorphicLayoutEffect(() => {
    const targetScrollY = pendingScrollRestoreRef.current
    if (targetScrollY === null) return
    pendingScrollRestoreRef.current = null
    if (window.scrollY !== targetScrollY) {
      window.scrollTo({ top: targetScrollY })
    }
    window.dispatchEvent(new Event(HEADINGS_LAYOUT_EVENT))
  }, [isEditingVisible, inlineState.phase])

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
    if (inlineState.phase === 'loading' || inlineState.phase === 'editing') return
    const measuredHeight = Math.round(articleWrapperRef.current?.getBoundingClientRect().height ?? 0)
    setLoadError(null)
    setInlineState({ phase: 'loading' })
    try {
      const [loadedModule, draftResult, mermaidResult] = await Promise.all([
        import('./inline-post-loader'),
        readDraftAction(postId),
        readPostMermaidSvgsAction(postId).catch(() => ({ status: 'error' as const, message: '' })),
      ])
      if (draftResult.status !== 'success') {
        setLoadError(draftResult.message)
        setInlineState({ phase: 'reading' })
        return
      }

      const initialBody = draftResult.value?.body ?? publishedContent.body
      // 限时预热代码块 Shiki 分词缓存，确保首帧代码即带高亮色，同时不阻塞超长文章进入编辑态。
      await Promise.race([
        loadedModule.warmInlineEditorCodeBlocks(initialBody).catch(() => {}),
        new Promise<void>(resolve => {
          window.setTimeout(resolve, SHIKI_WARMUP_TIMEOUT_MS)
        }),
      ])

      const mermaidSvgs = mermaidResult.status === 'success' ? mermaidResult.svgs : {}
      const latestScrollY = window.scrollY
      setInlineState({
        phase: 'editing',
        ready: false,
        draft: draftResult.value,
        mermaidSvgs,
        Loader: loadedModule.InlinePostLoader,
        bodyMinHeight: measuredHeight,
        scrollY: latestScrollY,
      })
    } catch {
      setLoadError(t.posts.loadingInlineError)
      setInlineState({ phase: 'reading' })
    }
  }

  const handleEditorReady = useCallback(() => {
    const liveScrollY = window.scrollY
    pendingScrollRestoreRef.current = liveScrollY
    setInlineState(prev =>
      prev.phase === 'editing' && !prev.ready
        ? { ...prev, ready: true, scrollY: liveScrollY }
        : prev,
    )
  }, [])

  const handleExitInline = useCallback(() => {
    pendingScrollRestoreRef.current = window.scrollY
    setInlineState({ phase: 'reading' })
  }, [])

  const LoadedInlinePostLoader = inlineState.phase === 'editing' ? inlineState.Loader : null
  const isEnteringEdit =
    inlineState.phase === 'loading' || (inlineState.phase === 'editing' && !inlineState.ready)

  return (
    <div className="relative [overflow-anchor:none]">
      {!isEditingVisible && (
        <>
          <Panes
            split="reading"
            side={
              headings.length > 0 ? (
                <div className="hidden md:block md:min-h-0 md:overflow-y-auto md:pb-6">
                  <TableOfContents headings={headings} variant="sidebar" />
                </div>
              ) : null
            }
          >
            <div className="max-w-160 pb-20">
              <header ref={headerRef} className="mb-8 space-y-3 border-b border-border/60 pb-6">
                <Button asChild variant="quiet" size="text" className="flex w-fit gap-0.5">
                  <Link href={routes.blog}>
                    <ChevronLeftIcon className="-ml-1" aria-hidden="true" />
                    {t.nav.writing}
                  </Link>
                </Button>
                <div className="flex min-h-8 flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <time dateTime={publishedAt}>
                    {formatDate(publishedAt, locale, 'long')}
                  </time>
                  {publishedContent.category && (
                    <>
                      <span aria-hidden="true">·</span>
                      <Badge asChild variant="outline" className="font-normal">
                        <Link href={routes.searchWith(publishedContent.category, 'posts')}>
                          {publishedContent.category}
                        </Link>
                      </Badge>
                    </>
                  )}
                </div>

                <h1 className="text-2xl font-medium leading-snug">
                  {publishedContent.title}
                </h1>

                {publishedContent.tags.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5">
                    {publishedContent.tags.map(tag => (
                      <li key={tag}>
                        <Badge asChild variant="secondary" className="font-normal text-muted-foreground hover:bg-accent hover:text-accent-foreground">
                          <Link href={routes.searchWith(tag, 'posts')}>
                            #{tag}
                          </Link>
                        </Badge>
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
                <div className="mb-6 md:hidden">
                  <TableOfContents headings={headings} variant="inline" />
                </div>
              )}

              <div ref={articleWrapperRef}>{articleSlot}</div>
            </div>
          </Panes>

          <StickyPostHeader
            title={publishedContent.title}
            headings={headings}
            sentinelRef={headerRef}
          />

          <FloatingDock
            label={t.blog.pageDockLabel}
            visibility="all"
            hideOnScrollDown="mobile"
            subtle
          >
            {commentDockSlot}
            {commentDockSlot && <FloatingDockDivider />}
            <CopyLinkDockButton />
            <InlineEditDockButton
              loading={isEnteringEdit}
              onClick={() => void enterInlineEdit()}
            />
          </FloatingDock>
        </>
      )}

      {inlineState.phase === 'editing' && LoadedInlinePostLoader && (
        <div
          aria-hidden={!inlineState.ready || undefined}
          className={
            inlineState.ready
              ? undefined
              : 'pointer-events-none invisible absolute inset-x-0 top-0 max-h-screen overflow-hidden'
          }
        >
          <LoadedInlinePostLoader
            postId={postId}
            initialDraft={inlineState.draft}
            initialMermaidSvgs={inlineState.mermaidSvgs}
            publishedAt={publishedAt}
            publishedContent={publishedContent}
            showDiffGutter={showDiffGutter}
            initialBodyMinHeight={inlineState.bodyMinHeight}
            initialScrollY={inlineState.scrollY}
            onEditorReady={handleEditorReady}
            onExitInline={handleExitInline}
          />
        </div>
      )}
    </div>
  )
}
