import type { Metadata } from 'next'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { getAdminSiteData } from '@/modules/site/server/site'
import { SiteAdmin } from '@/modules/site/ui/site-admin'

export const metadata: Metadata = { title: 'Site settings' }

export default async function AdminSitePage() {
  const { config, environment } = await getAdminSiteData()

  return (
    <Canvas>
      <main>
        <PageHeader
          title="Site settings"
          description={
            <p>Manage site metadata, profile introduction, social links, projects, work experience, and JSON import/export.</p>
          }
        />
        <SiteAdmin initial={config} environment={environment} />
      </main>
    </Canvas>
  )
}
