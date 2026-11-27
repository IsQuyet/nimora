import type { Metadata } from 'next'
import { getAdminSiteData } from '@/modules/site/server/site'
import { SiteAdmin } from '@/modules/site/ui/site-admin'

export const metadata: Metadata = { title: 'Site settings' }

export default async function AdminSettingsSitePage() {
  const { config, environment } = await getAdminSiteData()
  return <SiteAdmin initial={config} environment={environment} />
}
