import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { getAdminDraft } from '@/modules/posts/server/admin'
import { PostEditor } from '@/modules/posts/ui/post-editor'
import { routes } from '@/lib/routes'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).posts.editDraftTitle }
}

type EditDraftPageProps = {
  params: Promise<{ id: string }>
}

export default async function EditDraftPage({ params }: EditDraftPageProps) {
  const { id } = await params
  const [locale, draft] = await Promise.all([getRequestLocale(), getAdminDraft(id)])
  if (!draft) notFound()
  const t = getMessages(locale)

  return (
    <Canvas>
      <main>
        <PageHeader
          title={t.posts.editDraftTitle}
          back={{ href: routes.admin.posts, label: t.posts.backToPosts }}
          description={<p className="text-xs break-all">/blog/{draft.id}</p>}
        />
        <PostEditor key={draft.id} postId={draft.id} initial={draft} />
      </main>
    </Canvas>
  )
}
