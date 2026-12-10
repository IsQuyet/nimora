import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getMessages } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { withAdmin } from '@/modules/auth/server/admin'
import { getCommentWebhookSettingsView } from '@/modules/comments/server/credentials-webhook'
import { CommentWebhookSettings } from '@/modules/comments/ui/admin-webhook-settings'
import { listModelConfigs, listProviders } from '@/modules/llm/server/runtime'
import { AdminLlmProviders } from '@/modules/llm/ui/admin-llm-providers'
import { getMediaStorageSettingsView } from '@/modules/media/server/storage'
import { AdminStorageSettings } from '@/modules/media/ui/admin-storage-settings'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { getSystemSecurityData } from '@/modules/system/server/security'
import { SystemSecurityPanel } from '@/modules/system/ui/system-security-panel'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).siteSettings.systemPageTitle }
}

export default async function AdminSettingsSystemPage() {
  const [authorized, locale] = await Promise.all([
    withAdmin(() =>
      withDatabase(async database => {
        // 顺序读取以兼容 PGlite 单连接串行约束
        const security = await getSystemSecurityData(database)
        const providers = await listProviders(database)
        const models = await listModelConfigs(database)
        const storageSettings = await getMediaStorageSettingsView(database)
        const webhookSettings = await getCommentWebhookSettingsView(database)
        return { security, providers, models, storageSettings, webhookSettings }
      }),
    ),
    getRequestLocale(),
  ])
  if (!authorized.authorized) redirect(routes.login)

  const t = getMessages(locale)
  const { security, providers, models, storageSettings, webhookSettings } = authorized.value

  return (
    <div className="space-y-8">
      <SystemSecurityPanel initial={security} />

      <AdminLlmProviders
        encryptionReady={security.encryptionReady}
        initialProviders={providers}
        initialModels={models}
      />

      <section aria-labelledby="system-infra-heading" className="space-y-6 border-t pt-8">
        <div className="space-y-1">
          <h2 id="system-infra-heading" className="text-lg font-medium">
            {t.systemSecurity.infraHeading}
          </h2>
          <p className="text-sm text-muted-foreground">{t.systemSecurity.infraDesc}</p>
        </div>

        <AdminStorageSettings initial={storageSettings} />
        <CommentWebhookSettings initial={webhookSettings} />
      </section>
    </div>
  )
}
