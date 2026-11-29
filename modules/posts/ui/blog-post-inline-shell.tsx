'use client'

import { useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { Panes } from '@/components/layout/panes'
import { useI18n } from '@/lib/i18n'
import type { MarkdownHeading } from '@/modules/markdown/headings'
import { TableOfContents } from '@/modules/markdown/ui/toc'
import { PostActions } from './post-actions'

function InlineEditorLoadingFallback() {
  const { t } = useI18n()
  return (
    <p role="status" className="py-12 text-sm text-muted-foreground">
      {t.editor.loadingInlineEditor}
    </p>
  )
}

const LazyInlinePostLoader = dynamic(
  () => import('./inline-post-loader').then(module => module.InlinePostLoader),
  {
    ssr: false,
    loading: () => <InlineEditorLoadingFallback />,
  },
)

type BlogPostInlineShellProps = {
  postId: string
  publishedAt: string
  headings: MarkdownHeading[]
  headerSlot: ReactNode
  articleSlot: ReactNode
  commentsSlot: ReactNode
}

/**
 * 文章公开阅读与管理员就地编辑切换外壳：
 * - 普通访客与默认进入保持零编辑器 JS 开销的纯服务端 HTML 阅读视图；
 * - 管理员点击「Edit inline / 就地编辑」后按需动态加载统一编辑器核心。
 */
export function BlogPostInlineShell({
  postId,
  publishedAt,
  headings,
  headerSlot,
  articleSlot,
  commentsSlot,
}: BlogPostInlineShellProps) {
  const [inlineEditing, setInlineEditing] = useState(false)

  if (inlineEditing) {
    return (
      <div className="space-y-12">
        <LazyInlinePostLoader
          postId={postId}
          publishedAt={publishedAt}
          onExitInline={() => setInlineEditing(false)}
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
            <PostActions postId={postId} onEnterInlineEdit={() => setInlineEditing(true)} />
          </div>
        </>
      }
    >
      {headerSlot}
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
