import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getMessages } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { getAgentPolicySettingsData } from '@/modules/agent-policy/server/store'
import { AgentPolicyAdmin } from '@/modules/agent-policy/ui/agent-policy-admin'
import { withAdmin } from '@/modules/auth/server/admin'
import { listModelConfigs, listProviderSummaries } from '@/modules/llm/server/runtime'
import { AdminLlmModelsPolicy } from '@/modules/llm/ui/admin-llm-models-policy'
import { getRequestLocale } from '@/modules/preferences/server/locale'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).siteSettings.agentPageTitle }
}

export default async function AdminSettingsAgentPage() {
  const authorized = await withAdmin(() =>
    withDatabase(async database => {
      // 顺序读取以兼容 PGlite 单连接串行约束
      const providers = await listProviderSummaries(database)
      const models = await listModelConfigs(database)
      const policyData = await getAgentPolicySettingsData(database)
      return { providers, models, policyData }
    }),
  )
  if (!authorized.authorized) redirect(routes.login)

  const { providers, models, policyData } = authorized.value
  const providerMap = new Map(providers.map(provider => [provider.id, provider]))
  const hasEnabledPublicModel = models.some(model => {
    const parent = providerMap.get(model.providerId)
    return Boolean(parent?.enabled && model.enabled && model.publicEnabled)
  })

  return (
    <div className="space-y-8">
      <AdminLlmModelsPolicy initialProviders={providers} initialModels={models} />
      <AgentPolicyAdmin initial={policyData} hasEnabledPublicModel={hasEnabledPublicModel} />
    </div>
  )
}
