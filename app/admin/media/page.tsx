import type { Metadata } from 'next'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { routes } from '@/lib/routes'
import { hasMediaUploadStorage } from '@/lib/server/platform'
import { getSiteAdminMedia } from '@/modules/site/server/media-admin'
import { MediaLibrary } from '@/modules/site/ui/media-library'

export const metadata: Metadata = { title: 'Media' }

export default async function AdminMediaPage() {
  const items = await getSiteAdminMedia()
  const storageReady = hasMediaUploadStorage()

  return (
    <Canvas>
      <main>
        <PageHeader
          title="Media"
          back={{ href: routes.admin.home, label: 'Back to posts' }}
          description={<p>Uploaded images and where they are referenced across posts and gallery items.</p>}
        />
        {!storageReady && (
          <p role="status" className="mb-6 rounded-xl border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
            Object storage (<code className="text-foreground">S3_BUCKET</code>) is not configured for this serverless deployment. Media upload and storage operations require S3 or Cloudflare R2.
          </p>
        )}
        <MediaLibrary items={items} />
      </main>
    </Canvas>
  )
}
