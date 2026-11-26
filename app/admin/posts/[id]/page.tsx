import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { getAdminAgentPageState } from '@/modules/agent/server/agent'
import { PostAgentDrawer } from '@/modules/agent/ui/post-agent-drawer'
import { getAdminDraft } from '@/modules/posts/server/admin'
import { PostEditor } from '@/modules/posts/ui/post-editor'
import { routes } from '@/lib/routes'

export const metadata: Metadata = { title: 'Edit draft' }

type EditDraftPageProps = {
  params: Promise<{ id: string }>
}

export default async function EditDraftPage({ params }: EditDraftPageProps) {
  const { id } = await params
  const draft = await getAdminDraft(id)
  if (!draft) notFound()
  const agentState = await getAdminAgentPageState({ postId: draft.id })

  return (
    <Canvas>
      <main>
        <PageHeader
          title="Edit draft"
          back={{ href: routes.admin.home, label: 'Back to posts' }}
          description={<p className="text-xs break-all">/blog/{draft.id}</p>}
          actions={
            <PostAgentDrawer
              configured={agentState.configured}
              databaseConfigured={agentState.databaseConfigured}
              model={agentState.model}
              post={{
                id: draft.id,
                title: draft.title,
                description: draft.description,
                body: draft.body,
                revisionId: draft.revisionId,
              }}
              initialConversations={agentState.conversations}
              initialDetail={agentState.activeDetail}
            />
          }
        />
        <PostEditor key={draft.id} postId={draft.id} initial={draft} />
      </main>
    </Canvas>
  )
}
