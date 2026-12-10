import { randomUUID } from 'node:crypto'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { Canvas } from '@/components/layout/canvas'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { requireAdminSession } from '@/modules/auth/server/auth'
import { getAdminDraft } from '@/modules/posts/server/admin'
import { postIdSchema } from '@/modules/posts/model'
import { PostEditor } from '@/modules/posts/ui/post-editor'
import { getSiteShell } from '@/modules/site/server/site'
import { routes } from '@/lib/routes'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).posts.newDraftTitle }
}

export default async function NewDraftPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdminSession()
  const identity = postIdSchema.optional().safeParse((await searchParams).draft)
  if (!identity.success) notFound()
  if (!identity.data) redirect(routes.admin.newDraft(randomUUID()))
  const id = identity.data
  const [initial, { preferences }] = await Promise.all([getAdminDraft(id), getSiteShell()])

  return (
    <Canvas>
      <main>
        <PostEditor key={id} postId={id} initial={initial} showDiffGutter={preferences.editorDiffGutter !== false} />
      </main>
    </Canvas>
  )
}
