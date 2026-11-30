import type { Metadata } from 'next'
import Link from 'next/link'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { getBlogPosts } from '@/modules/posts/server/public'
import { getMessages, formatDate } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { DatabaseNotConfiguredNotice } from '@/modules/site/ui/database-notice'
import { routes } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Blog',
  alternates: { canonical: routes.blog },
}

export default async function BlogIndexPage() {
  const locale = await getRequestLocale()
  const t = getMessages(locale)
  if (!isDatabaseConfigured()) {
    return (
      <Canvas>
        <main>
          <PageHeader title={t.nav.writing} />
          <DatabaseNotConfiguredNotice />
        </main>
      </Canvas>
    )
  }

  const posts = await getBlogPosts()

  return (
    <Canvas>
      <main>
        <PageHeader title={t.nav.writing} />
        {posts.length > 0 ? (
          <ul aria-label="Posts" className="divide-y divide-border border-y">
            {posts.map(post => (
              <li
                key={post.id}
                className="group relative -mx-3 rounded-2xl px-3 py-5 transition-colors hover:bg-accent/60 has-focus-visible:bg-accent/60"
              >
                <div className="canvas-grid gap-y-3">
                  <div className="col-span-full flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-muted-foreground md:col-span-2 md:flex-col md:pt-0.5">
                    <time dateTime={post.publishedAt}>
                      {formatDate(post.publishedAt, locale)}
                    </time>
                    {post.category && (
                      <span className="inline-flex w-fit rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground">
                        {post.category}
                      </span>
                    )}
                  </div>
                  <div className="col-span-full space-y-2 md:col-span-8">
                    <h2 className="font-medium text-foreground">
                      <Link
                        href={routes.post(post.id)}
                        className="outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:underline"
                      >
                        {post.title}
                      </Link>
                    </h2>
                    {post.description && <p className="text-sm leading-relaxed text-muted-foreground">{post.description}</p>}
                    {post.tags.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5 pt-0.5">
                        {post.tags.map(tag => (
                          <li key={tag} className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
                            #{tag}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {post.coverImage && (
                    <div className="col-span-full overflow-hidden rounded-lg border border-border bg-muted md:col-span-2">
                      <img
                        src={post.coverImage}
                        alt=""
                        className="aspect-16/10 h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{t.blog.noPublishedPosts}</p>
        )}
      </main>
    </Canvas>
  )
}
