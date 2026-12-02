import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Canvas } from '@/components/layout/canvas'
import { ScrollProgress } from '@/components/motion/scroll-progress'
import { getPublishedCommentsForPost } from '@/modules/comments/server/public'
import {
  PostCommentsDockTrigger,
  PostCommentsDrawer,
  PostCommentsProvider,
  PostCommentsSidebarTrigger,
  PostCommentsSummaryBar,
} from '@/modules/comments/ui/post-comments'
import { MarkdownContent } from '@/modules/markdown/server/content'
import { extractMarkdownHeadings } from '@/modules/markdown/headings'
import { extractMermaidBlocks, hashMermaidSource } from '@/modules/markdown/mermaid-static'
import { MarkdownProse } from '@/modules/markdown/ui/prose'
import { getBlogPost, getBlogPostMermaidSvgs } from '@/modules/posts/server/public'
import { BlogPostInlineShell } from '@/modules/posts/ui/blog-post-inline-shell'
import { getRequestLocale } from '@/lib/i18n/server'
import { routes } from '@/lib/routes'
import { getSiteShell } from '@/modules/site/server/site'

type BlogPostPageProps = {
  params: Promise<{ id: string }>
}

export async function generateMetadata({
  params,
}: BlogPostPageProps): Promise<Metadata> {
  const { id } = await params
  const post = await getBlogPost(id)
  if (!post) notFound()

  return {
    title: post.title,
    description: post.description,
    alternates: { canonical: routes.post(post.id) },
  }
}

export default async function BlogPostPage({ params }: BlogPostPageProps) {
  const { id } = await params
  const post = await getBlogPost(id)
  if (!post) notFound()
  const [headings, initialComments, mermaidSvgs, , { site }] = await Promise.all([
    Promise.resolve(extractMarkdownHeadings(post.body)),
    getPublishedCommentsForPost(post.id),
    getBlogPostMermaidSvgs(post.id),
    getRequestLocale(),
    getSiteShell(),
  ])
  const hasMissingMermaidCache = extractMermaidBlocks(post.body).some(
    block => !mermaidSvgs[hashMermaidSource(block)],
  )

  return (
    <>
      <ScrollProgress className="fixed top-0 z-50 h-0.5 bg-foreground/30" springOptions={{ bounce: 0 }} />
      <Canvas>
        <PostCommentsProvider postId={post.id} initialThreads={initialComments}>
          <BlogPostInlineShell
            postId={post.id}
            publishedAt={post.publishedAt}
            showDiffGutter={site.editorDiffGutter !== false}
            hasMissingMermaidCache={hasMissingMermaidCache}
            publishedContent={{
              title: post.title,
              description: post.description,
              body: post.body,
              category: post.category,
              tags: post.tags,
              coverImage: post.coverImage,
              customPublishedAt: post.customPublishedAt,
            }}
            headings={headings}
            articleSlot={
              <MarkdownProse as="main" className="max-w-160">
                <MarkdownContent source={post.body} mermaidSvgs={mermaidSvgs} />
              </MarkdownProse>
            }
            commentActionSlot={<PostCommentsSidebarTrigger />}
            commentDockSlot={<PostCommentsDockTrigger />}
            commentsSlot={<PostCommentsSummaryBar />}
          />
          <PostCommentsDrawer />
        </PostCommentsProvider>
      </Canvas>
    </>
  )
}
