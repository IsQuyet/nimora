import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeftIcon } from 'lucide-react'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { setUserControlStatusAction } from '@/modules/access/server/actions/access'
import { withAdmin } from '@/modules/auth/server/admin'
import { createCommentStore } from '@/modules/comments/server/store'
import { CommentsAdmin } from '@/modules/comments/ui/comments-admin'

export const metadata: Metadata = { title: 'Comments' }

export default async function AdminCommentsPage() {
  // 顺序读取以兼容 PGlite 单连接串行约束
  const result = await withAdmin(() =>
    withDatabase(database => createCommentStore(database).listForAdmin()),
  )
  if (!result.authorized) redirect(routes.login)
  const locale = await getRequestLocale()
  const messages = getMessages(locale)
  const t = messages.commentsAdmin

  return (
    <Canvas>
      <main className="space-y-6">
        <PageHeader
          title={t.title}
          description={<p>{t.description}</p>}
          actions={
            <Button asChild variant="outline">
              <Link href={routes.admin.home}>
                <ArrowLeftIcon aria-hidden="true" />
                <span>{messages.admin.backToOverview}</span>
              </Link>
            </Button>
          }
        />
        <CommentsAdmin
          initialItems={result.value}
          onSetUserStatus={setUserControlStatusAction}
        />
      </main>
    </Canvas>
  )
}
