import type { Metadata } from 'next'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { getAdminHomepageData } from '@/modules/site/server/home'
import { HomeAdmin } from '@/modules/site/ui/home-admin'

export const metadata: Metadata = { title: 'Homepage' }

export default async function AdminHomepagePage() {
  const initial = await getAdminHomepageData()

  return (
    <Canvas>
      <main>
        <PageHeader
          title="Homepage"
          description={<p>Control homepage sections, order, selection mode, and individual featured entries.</p>}
        />
        <HomeAdmin initial={initial} />
      </main>
    </Canvas>
  )
}
