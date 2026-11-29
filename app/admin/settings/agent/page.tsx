import type { Metadata } from 'next'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { getAdminAgentSettingsPageData } from '@/modules/agent/server/agent'
import { AgentSettingsAdmin } from '@/modules/agent/ui/agent-settings-admin'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).siteSettings.agentPageTitle }
}

export default async function AdminSettingsAgentPage() {
  const initial = await getAdminAgentSettingsPageData()
  return <AgentSettingsAdmin initial={initial} initialUsers={initial.users ?? []} />
}
