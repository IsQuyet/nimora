import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Canvas } from '@/components/layout/canvas'
import { ScrollProgress } from '@/components/motion/scroll-progress'
import { getPublishedCommentsForPost } from '@/modules/comments/server/public'
import {
  PostCommentsDockTrigger,
  PostCommentsDrawer,
  PostCommentsProvider,
} from '@/modules/comments/ui/post-comments'
import { MarkdownContent } from '@/modules/markdown/server/content'
import { extractMarkdownHeadings } from '@/modules/markdown/headings'
import { extractMermaidBlocks, hashMermaidSource } from '@/modules/markdown/mermaid-static'
import { MarkdownProse } from '@/modules/markdown/ui/prose'
import {
  getBlogPost,
  getBlogPostMermaidSvgs,
  getBlogPostReadingFooter,
} from '@/modules/posts/server/public'
import { BlogPostInlineShell } from '@/modules/posts/ui/blog-post-inline-shell'
import { PostReadingFooter } from '@/modules/posts/ui/post-reading-footer'
import { getRequestLocale } from '@/modules/preferences/server/locale'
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
  const headings = extractMarkdownHeadings(post.body)
  const initialComments = await getPublishedCommentsForPost(post.id)
  // 同一文章的缓存中可能还存有未公开版本的图，只传当前公开正文引用的部分。
  const cache = await getBlogPostMermaidSvgs(post.id)
  const hashes = extractMermaidBlocks(post.body).map(hashMermaidSource)
  const mermaidSvgs = Object.fromEntries(hashes.filter(hash => cache[hash]).map(hash => [hash, cache[hash]]))
  const readingFooter = await getBlogPostReadingFooter(post.id)
  const locale = await getRequestLocale()
  const { preferences } = await getSiteShell()
  const hasMissingMermaidCache = hashes.some(hash => !mermaidSvgs[hash])

  return (
    <>
      <ScrollProgress className="fixed top-0 z-50 h-0.5 bg-primary/50" springOptions={{ bounce: 0 }} />
      <Canvas>
        <PostCommentsProvider postId={post.id} initialThreads={initialComments}>
          <BlogPostInlineShell
            postId={post.id}
            mermaidSvgs={mermaidSvgs}
            publishedAt={post.publishedAt}
            showDiffGutter={preferences.editorDiffGutter !== false}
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
            footerSlot={<PostReadingFooter footer={readingFooter} locale={locale} />}
            commentDockSlot={<PostCommentsDockTrigger />}
          />
          <PostCommentsDrawer />
        </PostCommentsProvider>
      </Canvas>
    </>
  )
}
