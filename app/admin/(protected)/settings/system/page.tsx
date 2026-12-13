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
import { SystemMasterKeyPanel, SystemRuntimeStatusCard } from '@/modules/system/ui/system-security-panel'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).siteSettings.systemPageTitle }
}

export default async function AdminSettingsSystemPage() {
  // 顺序读取以兼容 PGlite 单连接串行约束（getRequestLocale 亦可能查库）
  const authorized = await withAdmin(() =>
    withDatabase(async database => {
      const security = await getSystemSecurityData(database)
      const providers = await listProviders(database)
      const models = await listModelConfigs(database)
      const storageSettings = await getMediaStorageSettingsView(database)
      const webhookSettings = await getCommentWebhookSettingsView(database)
      return { security, providers, models, storageSettings, webhookSettings }
    }),
  )
  if (!authorized.authorized) redirect(routes.login)

  const locale = await getRequestLocale()
  const t = getMessages(locale)
  const { security, providers, models, storageSettings, webhookSettings } = authorized.value

  return (
    <div className="space-y-8">
      <SystemRuntimeStatusCard initial={security} />

      <section aria-labelledby="system-storage-heading" className="space-y-4 border-t pt-8">
        <div className="space-y-1">
          <h2 id="system-storage-heading" className="text-lg font-medium">
            {t.systemSecurity.storageSectionHeading}
          </h2>
          <p className="text-sm text-muted-foreground">{t.systemSecurity.storageSectionDesc}</p>
        </div>

        <AdminStorageSettings initial={storageSettings} />
      </section>

      <AdminLlmProviders
        encryptionReady={security.encryptionReady}
        initialProviders={providers}
        initialModels={models}
      />

      <CommentWebhookSettings initial={webhookSettings} />

      <SystemMasterKeyPanel initial={security} />
    </div>
  )
}
