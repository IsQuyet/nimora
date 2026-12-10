import type { Metadata } from 'next'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { routes } from '@/lib/routes'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { getGalleryItems } from '@/modules/gallery/server/public'
import { GalleryGrid } from '@/modules/gallery/ui/gallery-grid'
import { DatabaseNotConfiguredNotice } from '@/modules/site/ui/database-notice'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  const t = getMessages(locale)
  return {
    title: t.gallery.title,
    alternates: { canonical: routes.gallery },
  }
}

export default async function GalleryIndexPage() {
  const locale = await getRequestLocale()
  const t = getMessages(locale)

  if (!isDatabaseConfigured()) {
    return (
      <Canvas>
        <main>
          <PageHeader title={t.gallery.title} />
          <DatabaseNotConfiguredNotice />
        </main>
      </Canvas>
    )
  }

  const items = await getGalleryItems()

  return (
    <Canvas>
      <main>
        <PageHeader title={t.gallery.title} />
        <GalleryGrid items={items} variant="archive" />
      </main>
    </Canvas>
  )
}
