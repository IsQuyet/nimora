import type { Metadata } from 'next'
import { getAdminHomepageData } from '@/modules/site/server/home'
import { HomeAdmin } from '@/modules/site/ui/home-admin'

export const metadata: Metadata = { title: 'Homepage settings' }

export default async function AdminSettingsHomepagePage() {
  const initial = await getAdminHomepageData()
  return <HomeAdmin initial={initial} />
}
