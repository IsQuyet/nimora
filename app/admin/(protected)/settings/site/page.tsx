import type { Metadata } from 'next'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { withDatabase } from '@/lib/server/database'
import { getCommentWebhookSettingsView } from '@/modules/comments/server/webhook'
import { CommentWebhookSettings } from '@/modules/comments/ui/comment-webhook-settings'
import { getAdminSiteData } from '@/modules/site/server/site'
import { SiteAdmin } from '@/modules/site/ui/site-admin'
import { getSystemSecurityData } from '@/modules/system/server/security'
import { SystemSecurityPanel } from '@/modules/system/ui/system-security-panel'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).siteSettings.pageTitle }
}

export default async function AdminSettingsSitePage() {
  const { config, environment } = await getAdminSiteData()
  const { webhookSettings, systemSecurity } = await withDatabase(async database => {
    const webhookSettings = await getCommentWebhookSettingsView(database)
    const systemSecurity = await getSystemSecurityData(database)
    return { webhookSettings, systemSecurity }
  })
  return (
    <>
      <SiteAdmin initial={config} environment={environment} />
      <SystemSecurityPanel initial={systemSecurity} />
      <CommentWebhookSettings initial={webhookSettings} />
    </>
  )
}
