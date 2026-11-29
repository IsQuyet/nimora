import { randomUUID } from 'node:crypto'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { requireAdminSession } from '@/modules/auth/server/auth'
import { getAdminDraft } from '@/modules/posts/server/admin'
import { postIdSchema } from '@/modules/posts/model'
import { PostEditor } from '@/modules/posts/ui/post-editor'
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
  const [locale, initial] = await Promise.all([getRequestLocale(), getAdminDraft(id)])
  const t = getMessages(locale)

  return (
    <Canvas>
      <main>
        <PageHeader
          title={t.posts.newDraftTitle}
          back={{ href: routes.admin.posts, label: t.posts.backToPosts }}
          description={<p>{t.posts.newDraftDesc}</p>}
        />
        <PostEditor key={id} postId={id} initial={initial} />
      </main>
    </Canvas>
  )
}
