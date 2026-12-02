import type { Metadata } from 'next'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { withDatabase } from '@/lib/server/database'
import { getCommentWebhookSettingsView } from '@/modules/comments/server/webhook'
import { CommentWebhookSettings } from '@/modules/comments/ui/comment-webhook-settings'
import { getAdminSiteData } from '@/modules/site/server/site'
import { SiteAdmin } from '@/modules/site/ui/site-admin'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).siteSettings.pageTitle }
}

export default async function AdminSettingsSitePage() {
  const { config, environment } = await getAdminSiteData()
  const webhookSettings = await withDatabase(database => getCommentWebhookSettingsView(database))
  return (
    <>
      <SiteAdmin initial={config} environment={environment} />
      <CommentWebhookSettings initial={webhookSettings} />
    </>
  )
}
