import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Canvas } from '@/components/layout/canvas'
import { ScrollProgress } from '@/components/motion/scroll-progress'
import { getPublishedCommentsForPost } from '@/modules/comments/server/public'
import { PostComments } from '@/modules/comments/ui/post-comments'
import { MarkdownContent } from '@/modules/markdown/server/content'
import { extractMarkdownHeadings } from '@/modules/markdown/headings'
import { MarkdownProse } from '@/modules/markdown/ui/prose'
import { getBlogPost } from '@/modules/posts/server/public'
import { BlogPostInlineShell } from '@/modules/posts/ui/blog-post-inline-shell'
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
        <BlogPostInlineShell
          postId={post.id}
          publishedAt={post.publishedAt}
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
          headerSlot={
            <header className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <time dateTime={post.publishedAt}>
                  {formatDate(post.publishedAt, locale, 'long')}
                </time>
                {post.category && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="rounded-full border border-border px-2.5 py-0.5 text-xs text-foreground">
                      {post.category}
                    </span>
                  </>
                )}
              </div>
              <h1 className="text-2xl font-medium">{post.title}</h1>
              {post.tags.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {post.tags.map(tag => (
                    <li key={tag} className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
                      #{tag}
                    </li>
                  ))}
                </ul>
              )}
              {post.coverImage && (
                <img
                  src={post.coverImage}
                  alt={post.title}
                  className="mt-3 max-h-96 w-full rounded-xl border border-border bg-muted object-cover"
                />
              )}
            </header>
          }
          articleSlot={
            <MarkdownProse as="main" className="max-w-160">
              <MarkdownContent source={post.body} />
            </MarkdownProse>
          }
          commentsSlot={<PostComments postId={post.id} initialThreads={initialComments} />}
        />
      </Canvas>
    </>
  )
}
