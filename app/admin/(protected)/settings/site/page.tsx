import type { Metadata } from 'next'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { getAdminSiteAndHomeData } from '@/modules/site/server/site'
import { HomeAdmin } from '@/modules/site/ui/home-admin'
import { SiteAdmin } from '@/modules/site/ui/site-admin'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).siteSettings.pageTitle }
}

export default async function AdminSettingsSitePage() {
  const { siteConfig, homeData } = await getAdminSiteAndHomeData()
  return (
    <div className="space-y-12">
      <SiteAdmin initial={siteConfig} />
      <div className="border-t pt-10">
        <HomeAdmin initial={homeData} />
      </div>
    </div>
  )
}
