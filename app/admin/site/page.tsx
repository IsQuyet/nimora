import type { Metadata } from 'next'
import Link from 'next/link'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { routes } from '@/lib/routes'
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
          back={{ href: routes.admin.home, label: 'Back to posts' }}
          description={
            <p>Manage site metadata, profile introduction, social links, projects, work experience, and JSON import/export.</p>
          }
          actions={
            <>
              <Button asChild variant="outline">
                <Link href={routes.admin.homepage}>Homepage</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={routes.admin.gallery}>Gallery</Link>
              </Button>
            </>
          }
        />
        <SiteAdmin initial={config} environment={environment} />
      </main>
    </Canvas>
  )
}
