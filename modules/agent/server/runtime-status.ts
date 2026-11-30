import 'server-only'
import { cache } from 'react'
import { and, asc, desc, eq } from 'drizzle-orm'
import { connection } from 'next/server'
import { getSharedDatabase, type AppDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import {
  DEFAULT_AGENT_PROTOCOL,
  type AgentModelOption,
  type AgentProtocol,
  type AgentQuotaPolicy,
} from '../model'
import { DEFAULT_AGENT_QUOTA_POLICY, getAgentQuotaPolicy } from './quota-store'
import { agentModels, agentProviders } from './schema'

export type AgentRuntimeStatus = {
  configured: boolean
  databaseConfigured: boolean
  protocol: AgentProtocol
  model: string
  models: AgentModelOption[]
  publicConfigured: boolean
  publicModel: string
  publicModels: AgentModelOption[]
  quotaPolicy: AgentQuotaPolicy
}

export type PublicAgentRuntimeStatus = {
  databaseConfigured: boolean
  publicChatEnabled: boolean
  publicConfigured: boolean
  publicModel: string
  publicModels: AgentModelOption[]
}

/** 查询当前已启用供应商下的可用模型（可在 SQL 层直接按公开白名单过滤）。 */
export async function listEnabledModelOptions(
  database: AppDatabase,
  options: { publicOnly?: boolean } = {},
): Promise<AgentModelOption[]> {
  const conditions = [eq(agentProviders.enabled, true), eq(agentModels.enabled, true)]
  if (options.publicOnly) {
    conditions.push(eq(agentModels.publicEnabled, true))
  }

  const rows = await database
    .select({
      model: agentModels,
      providerName: agentProviders.name,
      protocol: agentProviders.protocol,
    })
    .from(agentModels)
    .innerJoin(agentProviders, eq(agentModels.providerId, agentProviders.id))
    .where(and(...conditions))
    .orderBy(
      desc(agentModels.isDefault),
      asc(agentModels.sortOrder),
      asc(agentModels.createdAt),
      asc(agentModels.id),
    )

  return rows.map(({ model, providerName, protocol }) => ({
    id: model.id,
    providerId: model.providerId,
    providerName,
    protocol,
    modelId: model.modelId,
    label: model.label || model.modelId,
    isReasoning: model.isReasoning,
    isDefault: model.isDefault,
    publicEnabled: model.publicEnabled,
  }))
}

/** 轻量级全站公共抽屉状态查询：不加载 AI SDK / 工具链，并在关闭公开聊天时跳过模型表查询。 */
export const getPublicAgentRuntimeStatus = cache(async (): Promise<PublicAgentRuntimeStatus> => {
  await connection()
  const databaseConfigured = isDatabaseConfigured()
  if (!databaseConfigured) {
    return {
      databaseConfigured: false,
      publicChatEnabled: false,
      publicConfigured: false,
      publicModel: '',
      publicModels: [],
    }
  }

  try {
    const database = await getSharedDatabase()
    const quotaPolicy = await getAgentQuotaPolicy(database)
    if (!quotaPolicy.publicChatEnabled) {
      return {
        databaseConfigured: true,
        publicChatEnabled: false,
        publicConfigured: false,
        publicModel: '',
        publicModels: [],
      }
    }

    const publicModels = await listEnabledModelOptions(database, { publicOnly: true })
    const defaultPublicOption = publicModels.find(item => item.isDefault) ?? publicModels[0] ?? null
    return {
      databaseConfigured: true,
      publicChatEnabled: true,
      publicConfigured: publicModels.length > 0,
      publicModel: defaultPublicOption?.modelId ?? '',
      publicModels,
    }
  } catch {
    return {
      databaseConfigured: true,
      publicChatEnabled: false,
      publicConfigured: false,
      publicModel: '',
      publicModels: [],
    }
  }
})

export const getAgentRuntimeStatus = cache(async (): Promise<AgentRuntimeStatus> => {
  const defaultPolicy: AgentQuotaPolicy = { ...DEFAULT_AGENT_QUOTA_POLICY, updatedAt: '' }
  const databaseConfigured = isDatabaseConfigured()
  if (!databaseConfigured) {
    return {
      configured: false,
      databaseConfigured: false,
      protocol: DEFAULT_AGENT_PROTOCOL,
      model: '',
      models: [],
      publicConfigured: false,
      publicModel: '',
      publicModels: [],
      quotaPolicy: defaultPolicy,
    }
  }

  try {
    const database = await getSharedDatabase()
    const [models, quotaPolicy] = await Promise.all([
      listEnabledModelOptions(database),
      getAgentQuotaPolicy(database),
    ])
    const defaultOption = models.find(item => item.isDefault) ?? models[0] ?? null
    const publicModels = models.filter(item => item.publicEnabled)
    const defaultPublicOption = publicModels.find(item => item.isDefault) ?? publicModels[0] ?? null
    return {
      configured: models.length > 0,
      databaseConfigured: true,
      protocol: defaultOption?.protocol ?? DEFAULT_AGENT_PROTOCOL,
      model: defaultOption?.modelId ?? '',
      models,
      publicConfigured: quotaPolicy.publicChatEnabled && publicModels.length > 0,
      publicModel: defaultPublicOption?.modelId ?? '',
      publicModels,
      quotaPolicy,
    }
  } catch {
    return {
      configured: false,
      databaseConfigured: true,
      protocol: DEFAULT_AGENT_PROTOCOL,
      model: '',
      models: [],
      publicConfigured: false,
      publicModel: '',
      publicModels: [],
      quotaPolicy: defaultPolicy,
    }
  }
})
