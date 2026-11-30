import type { Metadata } from 'next'
import Link from 'next/link'
import { ExternalLinkIcon, FilePlusIcon, FileUpIcon, MessageSquareIcon } from 'lucide-react'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { MagneticButton } from '@/components/motion/magnetic-button'
import { Button } from '@/components/ui/button'
import { formatDate, getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { routes } from '@/lib/routes'
import type { PostSummary } from '@/modules/posts/model'
import { getAdminPosts } from '@/modules/posts/server/admin'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  const t = getMessages(locale)
  return { title: t.admin.posts }
}

export default async function AdminPostsPage() {
  const [locale, posts] = await Promise.all([getRequestLocale(), getAdminPosts()])
  const t = getMessages(locale)
  const statusLabels: Record<PostSummary['status'], string> = {
    draft: t.posts.statusDraft,
    published: t.posts.statusPublished,
    modified: t.posts.statusModified,
  }

  return (
    <Canvas>
      <main>
        <PageHeader
          title={t.admin.posts}
          description={<p>{t.posts.listDescription}</p>}
          actions={
            <>
              <MagneticButton asChild variant="default">
                <Link href={routes.admin.newPost}>
                  <FilePlusIcon aria-hidden="true" />
                  <span>{t.admin.newDraft}</span>
                </Link>
              </MagneticButton>
              <Button asChild variant="outline">
                <Link href={routes.admin.comments}>
                  <MessageSquareIcon aria-hidden="true" />
                  <span>{t.admin.comments}</span>
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={routes.admin.import}>
                  <FileUpIcon aria-hidden="true" />
                  <span>{t.admin.importMarkdown}</span>
                </Link>
              </Button>
            </>
          }
        />
        {posts.length > 0 ? (
          <ul aria-label={t.admin.posts} className="divide-y divide-border border-y">
            {posts.map(post => (
              <li
                key={post.id}
                className="relative -mx-3 rounded-2xl px-3 py-5 transition-colors hover:bg-accent/60 has-focus-visible:bg-accent/60"
              >
                <div className="canvas-grid gap-y-2">
                  <div className="col-span-full space-y-1 md:col-span-8">
                    <h2 className="font-medium text-foreground">
                      <Link
                        href={routes.admin.post(post.id)}
                        className="outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:underline"
                      >
                        {post.title}
                      </Link>
                    </h2>
                    {post.description && (
                      <p className="text-sm text-muted-foreground">{post.description}</p>
                    )}
                    <p className="text-xs break-all text-muted-foreground">/blog/{post.id}</p>
                  </div>
                  <div className="col-span-full flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-muted-foreground md:col-span-4 md:flex-col md:items-end md:text-right">
                    <span className={post.status === 'published' ? undefined : 'text-foreground'}>
                      {statusLabels[post.status]}
                    </span>
                    <time dateTime={post.updatedAt}>
                      {t.posts.updatedAt(formatDate(post.updatedAt, locale))}
                    </time>
                    {post.status !== 'draft' && (
                      <Link
                        href={routes.post(post.id)}
                        className="relative z-10 inline-flex items-center gap-1 underline underline-offset-4 transition-colors hover:text-foreground"
                      >
                        <span>{t.posts.viewPublished}</span>
                        <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{t.posts.noPostsYet}</p>
        )}
      </main>
    </Canvas>
  )
}
