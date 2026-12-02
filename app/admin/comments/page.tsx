import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeftIcon } from 'lucide-react'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { MagneticButton } from '@/components/motion/magnetic-button'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { withAdmin } from '@/modules/auth/server/admin'
import { createCommentStore } from '@/modules/comments/server/store'
import { CommentsAdmin } from '@/modules/comments/ui/comments-admin'

export const metadata: Metadata = { title: 'Comments' }

export default async function AdminCommentsPage() {
  const [result, locale] = await Promise.all([
    withAdmin(() =>
      withDatabase(database => createCommentStore(database).listForAdmin()),
    ),
    getRequestLocale(),
  ])
  if (!result.authorized) redirect(routes.admin.login)
  const messages = getMessages(locale)
  const t = messages.commentsAdmin

  return (
    <Canvas>
      <main className="space-y-6">
        <PageHeader
          title={t.title}
          description={<p>{t.description}</p>}
          actions={
            <MagneticButton asChild variant="outline">
              <Link href={routes.admin.home}>
                <ArrowLeftIcon aria-hidden="true" />
                <span>{messages.admin.backToOverview}</span>
              </Link>
            </MagneticButton>
          }
        />
        <CommentsAdmin initialItems={result.value} />
      </main>
    </Canvas>
  )
}
