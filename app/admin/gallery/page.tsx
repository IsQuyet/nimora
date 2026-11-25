import type { Metadata } from 'next'
import Link from 'next/link'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { routes } from '@/lib/routes'
import { hasMediaUploadStorage } from '@/lib/server/platform'
import { getAdminGallery } from '@/modules/gallery/server/admin'
import { GalleryAdmin } from '@/modules/gallery/ui/gallery-admin'

export const metadata: Metadata = { title: 'Gallery' }

export default async function AdminGalleryPage() {
  const { items, assets } = await getAdminGallery()
  const storageReady = hasMediaUploadStorage()

  return (
    <Canvas>
      <main>
        <PageHeader
          title="Gallery"
          back={{ href: routes.admin.home, label: 'Back to posts' }}
          description={<p>Manage photos published to the gallery and their captions.</p>}
          actions={
            <>
              <Button asChild variant="outline">
                <Link href={routes.admin.site}>Site settings</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={routes.admin.homepage}>Homepage</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={routes.admin.media}>Media library</Link>
              </Button>
            </>
          }
        />
        {!storageReady && (
          <p role="status" className="mb-6 rounded-xl border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
            Object storage (<code className="text-foreground">S3_BUCKET</code>) is not configured for this serverless deployment. Uploading new images is disabled until S3 or Cloudflare R2 is configured.
          </p>
        )}
        <GalleryAdmin items={items} assets={assets} />
      </main>
    </Canvas>
  )
}
