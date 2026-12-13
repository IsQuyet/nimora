import type { Metadata } from 'next'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { getMessages } from '@/lib/i18n'
import { getSiteUrl } from '@/lib/server/site-config'
import { requireAdminSession } from '@/modules/auth/server/auth'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { AdminGuide } from '@/modules/system/ui/admin-guide'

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
  await requireAdminSession()
  const locale = await getRequestLocale()
  const t = getMessages(locale)
  const siteOrigin = resolveOriginSafely()

  return (
    <Canvas>
      <main className="space-y-8">
        <PageHeader title={t.guide.pageTitle} description={<p>{t.guide.pageDesc}</p>} />
        <AdminGuide siteOrigin={siteOrigin} />
      </main>
    </Canvas>
  )
}
