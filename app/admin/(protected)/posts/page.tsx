import type { Metadata } from 'next'
import Link from 'next/link'
import { FilePlusIcon, FileUpIcon } from 'lucide-react'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { getMessages } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { getAdminPosts } from '@/modules/posts/server/admin'
import { AdminPostList } from '@/modules/posts/ui/admin-post-list'
import { getRequestLocale } from '@/modules/preferences/server/locale'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  const t = getMessages(locale)
  return { title: t.admin.posts }
}

export default async function AdminPostsPage() {
  // 顺序读取以兼容 PGlite 单连接串行约束
  const posts = await getAdminPosts()
  const locale = await getRequestLocale()
  const t = getMessages(locale)

  return (
    <Canvas>
      <main>
        <PageHeader
          title={t.admin.posts}
          description={<p>{t.posts.listDescription}</p>}
          actions={
            <>
              <Button asChild variant="default">
                <Link href={routes.admin.newPost}>
                  <FilePlusIcon aria-hidden="true" />
                  <span>{t.admin.newDraft}</span>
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
