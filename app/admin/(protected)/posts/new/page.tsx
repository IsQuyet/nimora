import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Canvas } from '@/components/layout/canvas'
import { getMessages } from '@/lib/i18n'
import { requireAdminSession } from '@/modules/auth/server/auth'
import { postIdSchema } from '@/modules/posts/model'
import { getAdminPost } from '@/modules/posts/server/admin'
import { PostEditor } from '@/modules/posts/ui/post-editor'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { getSiteShell } from '@/modules/site/server/site'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).posts.newDraftTitle }
}

export default async function NewPostPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdminSession()
  const raw = (await searchParams).draft
  const parsed = postIdSchema.optional().safeParse(raw)
  if (!parsed.success) notFound()
  const [initial, { preferences }] = await Promise.all([
    parsed.data ? getAdminPost(parsed.data) : Promise.resolve(null),
    getSiteShell(),
  ])

  return (
    <Canvas>
      <main>
        <PostEditor
          key={parsed.data ?? 'new'}
          postId={parsed.data ?? null}
          initial={initial}
          showDiffGutter={preferences.editorDiffGutter !== false}
          diffDefaultView={preferences.diffDefaultView}
          diffFoldUnchanged={preferences.diffFoldUnchanged}
        />
      </main>
    </Canvas>
  )
}
