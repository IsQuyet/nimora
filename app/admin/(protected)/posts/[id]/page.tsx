import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Canvas } from '@/components/layout/canvas'
import { getMessages } from '@/lib/i18n'
import { getAdminPostBundle } from '@/modules/posts/server/admin'
import { PostEditor } from '@/modules/posts/ui/post-editor'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { getSiteShell } from '@/modules/site/server/site'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).posts.editDraftTitle }
}

type EditPostPageProps = {
  params: Promise<{ id: string }>
}

export default async function EditPostPage({ params }: EditPostPageProps) {
  const { id } = await params
  const [bundle, { preferences }] = await Promise.all([getAdminPostBundle(id), getSiteShell()])
  if (!bundle) notFound()

  return (
    <Canvas>
      <main>
        <PostEditor
          key={bundle.post.id}
          postId={bundle.post.id}
          initial={bundle.post}
          initialMermaidSvgs={bundle.mermaidSvgs}
          showDiffGutter={preferences.editorDiffGutter !== false}
          diffDefaultView={preferences.diffDefaultView}
          diffFoldUnchanged={preferences.diffFoldUnchanged}
        />
      </main>
    </Canvas>
  )
}
