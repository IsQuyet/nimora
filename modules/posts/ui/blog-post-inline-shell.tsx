'use client'

import { useRef, useState, type ComponentType, type ReactNode } from 'react'
import { Panes } from '@/components/layout/panes'
import { formatDate, useI18n } from '@/lib/i18n'
import type { MarkdownHeading } from '@/modules/markdown/headings'
import { TableOfContents } from '@/modules/markdown/ui/toc'
import type { DraftPost, PostContent } from '../model'
import { readDraftAction } from '../server/actions/writing'
import type { InlinePostLoaderProps } from './inline-post-loader'
import { InlineEditHeaderButton, PostActions } from './post-actions'
import { StickyPostHeader } from './sticky-post-header'

type BlogPostInlineShellProps = {
  postId: string
  publishedAt: string
  publishedContent: PostContent
  headings: MarkdownHeading[]
  articleSlot: ReactNode
  commentsSlot: ReactNode
}

type InlineLoaderComponent = ComponentType<InlinePostLoaderProps>

type InlinePhaseState =
  | { phase: 'reading' }
  | { phase: 'loading' }
  | { phase: 'editing'; draft: DraftPost | null; Loader: InlineLoaderComponent }

/**
 * 文章公开阅读与管理员就地编辑无缝切换外壳：
 * - 阅读态与编辑态共享完全一致的 `Panes split="reading"` 两栏架构与头部视觉层级，评论区始终留在主栏；
 * - 向下滚动越过标题时显示单行 VS Code Sticky 风格上下文条，保留标题、当前章节与快捷编辑按钮；
 * - 管理员点击「就地编辑」时在原阅读态保持显示的前提下按需加载编辑器与草稿，随后原地接管并锁定滚动条高度。
 */
export function BlogPostInlineShell({
  postId,
  publishedAt,
  publishedContent,
  headings,
  articleSlot,
  commentsSlot,
}: BlogPostInlineShellProps) {
  const { locale, t } = useI18n()
  const headerRef = useRef<HTMLElement>(null)
  const savedScrollYRef = useRef(0)
  const [inlineState, setInlineState] = useState<InlinePhaseState>({ phase: 'reading' })
  const [loadError, setLoadError] = useState<string | null>(null)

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
        footerSlot={commentsSlot}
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
              <PostActions postId={postId} />
            </div>
          </>
        }
      >
        <header ref={headerRef} className="mb-8 max-w-160 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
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
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h1 className="min-w-0 flex-1 text-2xl font-medium leading-snug">
              {publishedContent.title}
            </h1>
            <div className="shrink-0 pt-0.5">{editButton}</div>
          </div>
          {publishedContent.tags.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {publishedContent.tags.map(tag => (
                <li key={tag} className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
                  #{tag}
                </li>
              ))}
            </ul>
          )}
          {publishedContent.coverImage && (
            <img
              src={publishedContent.coverImage}
              alt={publishedContent.title}
              className="mt-2 max-h-96 w-full rounded-xl border border-border bg-muted object-cover"
            />
          )}
          {loadError && (
            <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {loadError}
            </p>
          )}
        </header>
        {headings.length > 0 && (
          <div className="mb-8 max-w-160 md:hidden">
            <TableOfContents headings={headings} variant="inline" />
          </div>
        )}
        {articleSlot}
        {commentsSlot}
      </Panes>
    </>
  )
}
