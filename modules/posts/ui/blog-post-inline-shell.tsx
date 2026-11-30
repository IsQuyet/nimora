'use client'

import { useRef, useState, type ComponentType, type ReactNode } from 'react'
import { ListTreeIcon } from 'lucide-react'
import { MobileDock, MobileDockButton, MobileDockDivider } from '@/components/layout/mobile-dock'
import { Panes } from '@/components/layout/panes'
import { formatDate, useI18n } from '@/lib/i18n'
import type { MarkdownHeading } from '@/modules/markdown/headings'
import { TableOfContents, TableOfContentsDrawer } from '@/modules/markdown/ui/toc'
import type { DraftPost, PostContent } from '../model'
import { readDraftAction } from '../server/actions/writing'
import type { InlinePostLoaderProps } from './inline-post-loader'
import {
  InlineEditDockButton,
  InlineEditHeaderButton,
  PostActions,
} from './post-actions'
import { StickyPostHeader } from './sticky-post-header'

type BlogPostInlineShellProps = {
  postId: string
  publishedAt: string
  publishedContent: PostContent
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
  | { phase: 'editing'; draft: DraftPost | null; Loader: InlineLoaderComponent }

/**
 * 文章公开阅读与管理员就地编辑无缝切换外壳：
 * - 阅读态与编辑态共享完全一致的 `Panes split="reading"` 两栏架构与头部视觉层级；
 * - 就地编辑触发按钮置入顶部元数据行右侧，`<h1>` 永远占据 100% 宽度，消除异步鉴权引起的标题换行与布局抖动；
 * - 向下滚动越过标题时显示单行 VS Code Sticky 上下文条，移动端点击章节与底部 Dock 均可唤起右侧目录/评论抽屉。
 */
export function BlogPostInlineShell({
  postId,
  publishedAt,
  publishedContent,
  headings,
  articleSlot,
  commentsSlot,
  commentActionSlot,
  commentDockSlot,
}: BlogPostInlineShellProps) {
  const { locale, t } = useI18n()
  const headerRef = useRef<HTMLElement>(null)
  const savedScrollYRef = useRef(0)
  const [inlineState, setInlineState] = useState<InlinePhaseState>({ phase: 'reading' })
  const [loadError, setLoadError] = useState<string | null>(null)
  const [tocDrawerOpen, setTocDrawerOpen] = useState(false)

  async function enterInlineEdit() {
    if (inlineState.phase === 'loading') return
    savedScrollYRef.current = window.scrollY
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
      })
      requestAnimationFrame(() => {
        window.scrollTo({ top: savedScrollYRef.current })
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
        onChapterClick={headings.length > 0 ? () => setTocDrawerOpen(true) : undefined}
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
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <div className="flex flex-wrap items-center gap-2">
              <time dateTime={publishedAt}>
                {formatDate(publishedAt, locale, 'long')}
              </time>
              {publishedContent.category && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="rounded-full border border-border px-2.5 py-0.5 text-xs text-foreground">
                    {publishedContent.category}
                  </span>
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
                <li
                  key={tag}
                  className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground"
                >
                  #{tag}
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

        {articleSlot}
        {commentsSlot}
      </Panes>

      {headings.length > 0 && (
        <TableOfContentsDrawer
          headings={headings}
          open={tocDrawerOpen}
          onOpenChange={setTocDrawerOpen}
        />
      )}

      {(headings.length > 0 || commentDockSlot) && (
        <MobileDock label={t.blog.pageDockLabel}>
          {headings.length > 0 && (
            <MobileDockButton
              icon={<ListTreeIcon />}
              label={t.blog.contentsShort}
              onClick={() => setTocDrawerOpen(true)}
            />
          )}
          {headings.length > 0 && commentDockSlot && <MobileDockDivider />}
          {commentDockSlot}
          <InlineEditDockButton
            loading={inlineState.phase === 'loading'}
            onClick={() => void enterInlineEdit()}
          />
        </MobileDock>
      )}
    </>
  )
}
