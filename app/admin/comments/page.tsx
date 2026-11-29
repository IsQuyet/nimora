import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { withAdmin } from '@/modules/auth/server/admin'
import { createCommentStore } from '@/modules/comments/server/store'
import { CommentsAdmin } from '@/modules/comments/ui/comments-admin'

export const metadata: Metadata = { title: 'Comments' }

export default async function AdminCommentsPage() {
  const result = await withAdmin(() =>
    withDatabase(database => createCommentStore(database).listForAdmin()),
  )
  if (!result.authorized) redirect(routes.admin.login)

  return (
    <Canvas>
      <main className="space-y-6">
        <PageHeader
          title="Comments"
          description={<p>Review pending visitor comments, feature them publicly, hide spam, or manage user access.</p>}
          actions={
            <Button asChild variant="outline">
              <Link href={routes.admin.posts}>Back to Posts</Link>
            </Button>
          }
        />
        <CommentsAdmin initialItems={result.value} />
      </main>
    </Canvas>
  )
}
