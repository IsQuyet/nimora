import type { Metadata } from 'next'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { getAdminAgentPageState } from '@/modules/agent/server/agent'
import { AgentWorkspace } from '@/modules/agent/ui/agent-workspace'

export const metadata: Metadata = { title: 'Agent assistant' }

export default async function AdminAgentPage() {
  const state = await getAdminAgentPageState()

  return (
    <Canvas>
      <main>
        <PageHeader
          title="Agent assistant"
          description={
            <p>
              Streaming author assistant powered by Vercel AI SDK with scoped site readers and approval-gated draft writing.
            </p>
          }
        />
        <AgentWorkspace
          configured={state.configured}
          databaseConfigured={state.databaseConfigured}
          protocol={state.protocol}
          model={state.model}
          initialConversations={state.conversations}
          initialDetail={state.activeDetail}
        />
      </main>
    </Canvas>
  )
}
