import type { Metadata } from 'next'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { getBlogPosts } from '@/modules/posts/server/public'
import { BlogPostList } from '@/modules/posts/ui/blog-post-list'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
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
          <BlogPostList posts={posts} locale={locale} />
        ) : (
          <p className="text-muted-foreground">{t.blog.noPublishedPosts}</p>
        )}
      </main>
    </Canvas>
  )
}
