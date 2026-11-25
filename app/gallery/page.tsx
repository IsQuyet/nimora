import type { Metadata } from 'next'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { routes } from '@/lib/routes'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { getGalleryItems } from '@/modules/gallery/server/public'
import { GalleryGrid } from '@/modules/gallery/ui/gallery-grid'
import { DatabaseNotConfiguredNotice } from '@/modules/site/ui/database-notice'

export const metadata: Metadata = {
  title: 'Gallery',
  alternates: { canonical: routes.gallery },
}

export default async function GalleryIndexPage() {
  if (!isDatabaseConfigured()) {
    return (
      <Canvas>
        <main>
          <PageHeader title="Gallery" />
          <DatabaseNotConfiguredNotice />
        </main>
      </Canvas>
    )
  }

  const items = await getGalleryItems()

  return (
    <Canvas>
      <main>
        <PageHeader title="Gallery" />
        <GalleryGrid items={items} variant="archive" />
      </main>
    </Canvas>
  )
}
