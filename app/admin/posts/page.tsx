import type { Metadata } from 'next'
import Link from 'next/link'
import { FilePlusIcon, FileUpIcon, MessageSquareIcon } from 'lucide-react'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { MagneticButton } from '@/components/motion/magnetic-button'
import { Button } from '@/components/ui/button'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { routes } from '@/lib/routes'
import { getAdminPosts } from '@/modules/posts/server/admin'
import { AdminPostList } from '@/modules/posts/ui/admin-post-list'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  const t = getMessages(locale)
  return { title: t.admin.posts }
}

export default async function AdminPostsPage() {
  const [locale, posts] = await Promise.all([getRequestLocale(), getAdminPosts()])
  const t = getMessages(locale)

  return (
    <Canvas>
      <main>
        <PageHeader
          title={t.admin.posts}
          back={{ href: routes.admin.home, label: t.admin.backToOverview }}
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
          <AdminPostList posts={posts} locale={locale} />
        ) : (
          <p className="text-muted-foreground">{t.posts.noPostsYet}</p>
        )}
      </main>
    </Canvas>
  )
}
