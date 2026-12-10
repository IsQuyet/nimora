import type { Metadata } from 'next'
import Link from 'next/link'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { routes } from '@/lib/routes'
import { GalleryAdmin } from '@/modules/gallery/ui/gallery-admin'
import { getAdminMediaPageData } from '@/modules/media-library/server/media-admin'
import { MediaLibrary } from '@/modules/media-library/ui/media-library'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).mediaAdmin.pageTitle }
}

export default async function AdminMediaPage() {
  const [locale, { galleryItems, assets, mediaItems, storageSettings }] = await Promise.all([
    getRequestLocale(),
    getAdminMediaPageData(),
  ])
  const t = getMessages(locale)
  const storageReady = storageSettings.activeMode !== 'unconfigured'

  return (
    <Canvas>
      <main className="space-y-10">
        <PageHeader
          title={t.mediaAdmin.pageTitle}
          back={{ href: routes.admin.home, label: t.admin.backToOverview }}
          description={<p>{t.mediaAdmin.pageDesc}</p>}
        />

        {!storageReady && (
          <Alert role="status">
            <AlertDescription className="text-muted-foreground">
              <p>
                {t.mediaAdmin.storageMissingPrefix}{' '}
                <Link href={routes.admin.settingsSystem} className="font-medium text-foreground underline underline-offset-4">
                  {t.mediaAdmin.storageMissingLink}
                </Link>{' '}
                {t.mediaAdmin.storageMissingSuffix}
              </p>
            </AlertDescription>
          </Alert>
        )}

        <section aria-label={t.mediaAdmin.gallerySectionLabel} className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-medium">{t.mediaAdmin.galleryHeading}</h2>
            <p className="text-sm text-muted-foreground">
              {t.mediaAdmin.galleryDescPrefix} <code className="text-foreground">/gallery</code> {t.mediaAdmin.galleryDescSuffix}
            </p>
          </div>
          <GalleryAdmin items={galleryItems} assets={assets} />
        </section>

        <section aria-label={t.mediaAdmin.mediaSectionLabel} className="space-y-4 border-t pt-8">
          <div className="space-y-1">
            <h2 className="text-lg font-medium">{t.mediaAdmin.mediaHeading}</h2>
            <p className="text-sm text-muted-foreground">
              {t.mediaAdmin.mediaDesc}
            </p>
          </div>
          <MediaLibrary items={mediaItems} />
        </section>
      </main>
    </Canvas>
  )
}
