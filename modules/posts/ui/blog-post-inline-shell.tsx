'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FloatingDock, FloatingDockDivider } from '@/components/layout/floating-dock'
import { Panes } from '@/components/layout/panes'
import { useI18n } from '@/lib/i18n'
import { authClient } from '@/modules/auth/client'
import { isAdminViewer } from '@/modules/auth/model'
import type { MarkdownHeading } from '@/modules/markdown/headings'
import type { MermaidSvgMap } from '@/modules/markdown/mermaid-static'
import { TableOfContents } from '@/modules/markdown/ui/toc'
import type { DraftPost, PostContent } from '../model'
import { readDraftAction, savePostMermaidSvgsAction } from '../server/actions/writing'
import { ArticleHeader } from './article-header'
import { CopyLinkDockButton, InlineEditDockButton } from './post-actions'
import { StickyPostHeader } from './sticky-post-header'

type ArticleProps = {
  postId: string
  publishedAt: string
  publishedContent: PostContent
  showDiffGutter?: boolean
  hasMissingMermaidCache?: boolean
  mermaidSvgs: MermaidSvgMap
  headings: MarkdownHeading[]
  articleSlot: ReactNode
  footerSlot?: ReactNode
  commentDockSlot?: ReactNode
}

type AuthorWorkspace = {
  Loader: typeof import('./inline-post-loader').InlinePostLoader
  draft: DraftPost | null
}

export function BlogPostInlineShell(props: ArticleProps) {
  const session = authClient.useSession()
  // 换文章或退出管理员身份才释放写作环境。访客不加载编辑分包和未公开内容。
  return isAdminViewer(session.data)
    ? <AuthorArticle key={props.postId} {...props} />
    : <ReadingArticle {...props} />
}

function AuthorArticle(props: ArticleProps) {
  const { postId, publishedContent, hasMissingMermaidCache } = props
  const { t } = useI18n()
  const [workspace, setWorkspace] = useState<AuthorWorkspace | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const [editing, setEditing] = useState(false)
  const firstBody = useRef(publishedContent.body)

  useEffect(() => {
    let active = true
    async function prepare() {
      const [loaded, draft] = await Promise.all([import('./inline-post-loader'), readDraftAction(postId)])
      if (!active) return
      if (draft.status !== 'success') {
        setFailed(true)
        return
      }
      await loaded.warmInlineEditorCodeBlocks(firstBody.current)
      if (active) setWorkspace({ Loader: loaded.InlinePostLoader, draft: draft.value })
    }
    void prepare().catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [postId, attempt])

  useEffect(() => {
    if (!hasMissingMermaidCache) return
    let active = true
    void import('@/modules/markdown/ui/mermaid-prerender')
      .then(({ prerenderMermaidBlocks }) => prerenderMermaidBlocks(publishedContent.body))
      .then(svgs => {
        if (active && Object.keys(svgs).length) return savePostMermaidSvgsAction({ postId, svgs })
      })
      .catch(() => { /* 缓存失败时仍可由展示节点直接渲染。 */ })
    return () => { active = false }
  }, [hasMissingMermaidCache, postId, publishedContent.body])

  if (!workspace) {
    return <ReadingArticle {...props} error={failed ? t.posts.loadingInlineError : undefined}
      onRetry={failed ? () => { setFailed(false); retry(value => value + 1) } : undefined} />
  }
  return (
    <workspace.Loader
      postId={postId}
      initial={workspace.draft}
      initialMermaidSvgs={props.mermaidSvgs}
      publishedAt={props.publishedAt}
      publishedContent={publishedContent}
      showDiffGutter={props.showDiffGutter}
      footerSlot={props.footerSlot}
      editing={editing}
      readingDock={<ReadingDock comments={props.commentDockSlot} onEdit={() => setEditing(true)} />}
      onExitInline={() => setEditing(false)}
    />
  )
}

function ReadingDock({ comments, onEdit }: { comments?: ReactNode; onEdit?: () => void }) {
  const { t } = useI18n()
  return (
    <FloatingDock label={t.blog.pageDockLabel}>
      {comments}
      {comments && <FloatingDockDivider />}
      <CopyLinkDockButton />
      {onEdit && <InlineEditDockButton loading={false} onClick={onEdit} />}
    </FloatingDock>
  )
}

function ReadingArticle({ publishedAt, publishedContent, headings, articleSlot, footerSlot, commentDockSlot, error, onRetry }:
  ArticleProps & { error?: string; onRetry?: () => void }) {
  const headerRef = useRef<HTMLElement>(null)
  return (
    <>
      <Panes split="reading" hideSideOnMobile side={headings.length > 0 ? (
        <div className="md:min-h-0 md:overflow-y-auto md:pb-6"><TableOfContents headings={headings} /></div>
      ) : null}>
        <div className="max-w-160">
          <ArticleHeader headerRef={headerRef} content={publishedContent} date={publishedContent.customPublishedAt ?? publishedAt} inline />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {articleSlot}
          {footerSlot}
        </div>
      </Panes>
      <StickyPostHeader title={publishedContent.title} headings={headings} sentinelRef={headerRef} />
      <ReadingDock comments={commentDockSlot} onEdit={onRetry} />
    </>
  )
}
