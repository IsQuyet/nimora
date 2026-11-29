'use client'

import { useRef, useState, type ComponentType, type ReactNode } from 'react'
import { Panes } from '@/components/layout/panes'
import { useI18n } from '@/lib/i18n'
import type { MarkdownHeading } from '@/modules/markdown/headings'
import { TableOfContents } from '@/modules/markdown/ui/toc'
import type { DraftPost, PostContent } from '../model'
import { readDraftAction } from '../server/actions/writing'
import type { InlinePostLoaderProps } from './inline-post-loader'
import { InlineEditHeaderButton, PostActions } from './post-actions'

type BlogPostInlineShellProps = {
  postId: string
  publishedAt: string
  publishedContent: PostContent
  headings: MarkdownHeading[]
  headerSlot: ReactNode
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
 * - 普通访客与默认进入保持零编辑器 JS 开销的纯服务端 HTML 阅读视图；
 * - 管理员点击文章头部的「就地编辑 / Edit inline」后，在保留现有正文、不闪烁白屏的前提下预加载编辑器与最新草稿；
 * - 加载完成后原地平滑接管并保持当前滚动位置。
 */
export function BlogPostInlineShell({
  postId,
  publishedAt,
  publishedContent,
  headings,
  headerSlot,
  articleSlot,
  commentsSlot,
}: BlogPostInlineShellProps) {
  const { t } = useI18n()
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
      <div className="space-y-12">
        <LoadedInlinePostLoader
          postId={postId}
          initialDraft={inlineState.draft}
          publishedAt={publishedAt}
          publishedContent={publishedContent}
          onExitInline={() => setInlineState({ phase: 'reading' })}
        />
        {commentsSlot}
      </div>
    )
  }

  return (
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
      <div className="mb-8 max-w-160 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">{headerSlot}</div>
          <div className="shrink-0 pt-1">
            <InlineEditHeaderButton
              loading={inlineState.phase === 'loading'}
              onClick={() => void enterInlineEdit()}
            />
          </div>
        </div>
        {loadError && (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {loadError}
          </p>
        )}
      </div>
      {headings.length > 0 && (
        <div className="mb-8 max-w-160 md:hidden">
          <TableOfContents headings={headings} variant="inline" />
        </div>
      )}
      {articleSlot}
      {commentsSlot}
    </Panes>
  )
}
