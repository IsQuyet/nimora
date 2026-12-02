import type { Metadata } from 'next'
import Link from 'next/link'
import { Settings2Icon } from 'lucide-react'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { MagneticButton } from '@/components/motion/magnetic-button'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { routes } from '@/lib/routes'
import { getSiteUrl } from '@/lib/server/site-config'
import { requireAdminSession } from '@/modules/auth/server/auth'
import { AdminGuide } from '@/modules/site/ui/admin-guide'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).guide.pageTitle }
}

function resolveOriginSafely() {
  try {
    return getSiteUrl().origin
  } catch {
    return ''
  }
}

export default async function AdminGuidePage() {
  const [, locale] = await Promise.all([requireAdminSession(), getRequestLocale()])
  const t = getMessages(locale)
  const siteOrigin = resolveOriginSafely()

  return (
    <Canvas>
      <main className="space-y-8">
        <PageHeader
          title={t.guide.pageTitle}
          back={{ href: routes.admin.home, label: t.admin.backToOverview }}
          description={<p>{t.guide.pageDesc}</p>}
          actions={
            <MagneticButton asChild variant="outline">
              <Link href={routes.admin.settingsSite}>
                <Settings2Icon aria-hidden="true" />
                <span>{t.guide.settingsBtn}</span>
              </Link>
            </MagneticButton>
          }
        />
        <AdminGuide siteOrigin={siteOrigin} />
      </main>
    </Canvas>
  )
}
