import type { Metadata } from 'next'
import { withDatabase } from '@/lib/server/database'
import { getAdminAgentSettingsPageData } from '@/modules/agent/server/agent'
import { AgentSettingsAdmin } from '@/modules/agent/ui/agent-settings-admin'
import { createUserControlStore } from '@/modules/auth/server/users'

export const metadata: Metadata = { title: 'Agent settings' }

export default async function AdminSettingsAgentPage() {
  const [initial, initialUsers] = await Promise.all([
    getAdminAgentSettingsPageData(),
    withDatabase(database => createUserControlStore(database).listUsers()),
  ])
  return <AgentSettingsAdmin initial={initial} initialUsers={initialUsers} />
}
