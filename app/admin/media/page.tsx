import type { Metadata } from 'next'
import Link from 'next/link'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { routes } from '@/lib/routes'
import { GalleryAdmin } from '@/modules/gallery/ui/gallery-admin'
import { getAdminMediaPageData } from '@/modules/site/server/media-admin'
import { MediaLibrary } from '@/modules/site/ui/media-library'

export const metadata: Metadata = { title: 'Media & Gallery' }

export default async function AdminMediaPage() {
  const { galleryItems, assets, mediaItems, storageSettings } = await getAdminMediaPageData()
  const storageReady = storageSettings.activeMode !== 'unconfigured'

  return (
    <Canvas>
      <main className="space-y-10">
        <PageHeader
          title="Media & Gallery"
          description={
            <p>
              Upload images, curate public gallery entries, copy Markdown references, and clean up unreferenced media assets.
            </p>
          }
        />

        {!storageReady && (
          <p role="status" className="rounded-xl border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
            Object storage is not configured for this serverless deployment.{' '}
            <Link href={routes.admin.settingsStorage} className="font-medium text-foreground underline underline-offset-4">
              Configure S3 / R2 in Settings → Storage
            </Link>{' '}
            before uploading images.
          </p>
        )}

        <section aria-label="Gallery management" className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-medium">Gallery</h2>
            <p className="text-sm text-muted-foreground">
              Photos published to the public <code className="text-foreground">/gallery</code> stream and their captions.
            </p>
          </div>
          <GalleryAdmin items={galleryItems} assets={assets} />
        </section>

        <section aria-label="Media assets library" className="space-y-4 border-t pt-8">
          <div className="space-y-1">
            <h2 className="text-lg font-medium">Media assets</h2>
            <p className="text-sm text-muted-foreground">
              Uploaded image pool and reference checks across posts and gallery items.
            </p>
          </div>
          <MediaLibrary items={mediaItems} />
        </section>
      </main>
    </Canvas>
  )
}
