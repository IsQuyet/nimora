import type { Metadata } from 'next'
import { getAdminAgentSettingsPageData } from '@/modules/agent/server/agent'
import { AgentSettingsAdmin } from '@/modules/agent/ui/agent-settings-admin'

export const metadata: Metadata = { title: 'Agent settings' }

export default async function AdminSettingsAgentPage() {
  const initial = await getAdminAgentSettingsPageData()
  return <AgentSettingsAdmin initial={initial} initialUsers={initial.users ?? []} />
}
