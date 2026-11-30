import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Canvas } from '@/components/layout/canvas'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { getAdminDraft } from '@/modules/posts/server/admin'
import { PostEditor } from '@/modules/posts/ui/post-editor'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).posts.editDraftTitle }
}

type EditDraftPageProps = {
  params: Promise<{ id: string }>
}

export default async function EditDraftPage({ params }: EditDraftPageProps) {
  const { id } = await params
  const draft = await getAdminDraft(id)
  if (!draft) notFound()

  return (
    <Canvas>
      <main>
        <PostEditor key={draft.id} postId={draft.id} initial={draft} />
      </main>
    </Canvas>
  )
}
