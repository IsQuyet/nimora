import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Canvas } from '@/components/layout/canvas'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { getAdminDraftWithPublished } from '@/modules/posts/server/admin'
import { PostEditor } from '@/modules/posts/ui/post-editor'
import { getSiteShell } from '@/modules/site/server/site'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).posts.editDraftTitle }
}

type EditDraftPageProps = {
  params: Promise<{ id: string }>
}

export default async function EditDraftPage({ params }: EditDraftPageProps) {
  const { id } = await params
  const [bundle, { preferences }] = await Promise.all([getAdminDraftWithPublished(id), getSiteShell()])
  if (!bundle) notFound()

  return (
    <Canvas>
      <main>
        <PostEditor
          key={bundle.draft.id}
          postId={bundle.draft.id}
          initial={bundle.draft}
          publishedContent={bundle.published}
          initialMermaidSvgs={bundle.mermaidSvgs}
          showDiffGutter={preferences.editorDiffGutter !== false}
        />
      </main>
    </Canvas>
  )
}
