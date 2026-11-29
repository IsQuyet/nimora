import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Canvas } from '@/components/layout/canvas'
import { Panes } from '@/components/layout/panes'
import { ScrollProgress } from '@/components/motion/scroll-progress'
import { getPublishedCommentsForPost } from '@/modules/comments/server/public'
import { PostComments } from '@/modules/comments/ui/post-comments'
import { MarkdownContent } from '@/modules/markdown/server/content'
import { extractMarkdownHeadings } from '@/modules/markdown/headings'
import { MarkdownProse } from '@/modules/markdown/ui/prose'
import { TableOfContents } from '@/modules/markdown/ui/toc'
import { getBlogPost } from '@/modules/posts/server/public'
import { PostActions } from '@/modules/posts/ui/post-actions'
import { formatDate } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { routes } from '@/lib/routes'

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
  const [headings, initialComments, locale] = await Promise.all([
    Promise.resolve(extractMarkdownHeadings(post.body)),
    getPublishedCommentsForPost(post.id),
    getRequestLocale(),
  ])

  return (
    <>
      <ScrollProgress className="fixed top-0 z-50 h-0.5 bg-foreground/30" springOptions={{ bounce: 0 }} />
      <Canvas>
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
                <PostActions postId={post.id} />
              </div>
            </>
          }
        >
          <header className="mb-8 max-w-160 space-y-2">
            <h1 className="text-2xl font-medium">{post.title}</h1>
            <time dateTime={post.publishedAt} className="block text-sm text-muted-foreground">
              {formatDate(post.publishedAt, locale, 'long')}
            </time>
          </header>
          {headings.length > 0 && (
            <div className="mb-8 max-w-160 md:hidden">
              <TableOfContents headings={headings} variant="inline" />
            </div>
          )}
          <MarkdownProse as="main" className="max-w-160">
            <MarkdownContent source={post.body} />
          </MarkdownProse>
          <PostComments postId={post.id} initialThreads={initialComments} />
        </Panes>
      </Canvas>
    </>
  )
}
