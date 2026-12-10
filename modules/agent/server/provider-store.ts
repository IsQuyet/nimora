import 'server-only'
import { randomUUID } from 'node:crypto'
import type { LanguageModel } from 'ai'
import { and, asc, desc, eq } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { UserFacingError } from '@/lib/server/user-facing-error'
import {
  decryptStoredSecret,
  encryptStoredSecret,
  hasEncryptionSecret,
  maskSecret,
} from '@/modules/auth/server/secret-crypto'
import {
  agentModelInputSchema,
  agentProviderInputSchema,
  type AgentModelConfig,
  type AgentProtocol,
  type AgentProviderPublic,
  type AgentSettingsData,
} from '../model'
import {
  createProtocolLanguageModel,
  fetchUpstreamModels,
  testAgentModelConnection,
  type ModelConnectionTestResult,
  type UpstreamModelDiscovery,
} from './provider'
import {
  getAgentQuotaPolicy,
  getAgentWritingMemory,
  getTodayGlobalPublicUsage,
  listBlockedPublicIps,
  listTopPublicIps,
} from './quota-store'
import { listEnabledModelOptions } from './runtime-status'
import { agentModels, agentProviders, agentRuns } from './schema'

export { listEnabledModelOptions }

const AGENT_PROVIDER_SECRET_CONTEXT = 'agent:provider:v1'

export type OpenAIProviderStepOptions = {
  openai: {
    store?: false
    forceReasoning?: true
  }
}

export type ResolvedModelTarget = {
  modelRecordId: string
  modelId: string
  providerId: string
  providerName: string
  protocol: AgentProtocol
  isReasoning: boolean
  statelessStore: boolean
  languageModel: LanguageModel
  providerOptions?: OpenAIProviderStepOptions
}

function toPublicProvider(row: typeof agentProviders.$inferSelect): AgentProviderPublic {
  return {
    id: row.id,
    name: row.name,
    protocol: row.protocol,
    baseUrl: row.baseUrl ?? '',
    hasApiKey: Boolean(row.encryptedApiKey),
    apiKeyMask: row.apiKeyMask,
    enabled: row.enabled,
    statelessStore: row.statelessStore,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function buildProviderOptions(protocol: AgentProtocol, options: {
  statelessStore: boolean
  isReasoning: boolean
}): OpenAIProviderStepOptions | undefined {
  if (protocol !== 'openai-responses') return undefined
  const openaiOptions: OpenAIProviderStepOptions['openai'] = {}
  if (options.statelessStore) {
    openaiOptions.store = false
  }
  if (options.isReasoning) {
    openaiOptions.forceReasoning = true
  }
  return Object.keys(openaiOptions).length > 0 ? { openai: openaiOptions } : undefined
}

export async function listProviders(database: AppDatabase): Promise<AgentProviderPublic[]> {
  const rows = await database
    .select()
    .from(agentProviders)
    .orderBy(asc(agentProviders.createdAt), asc(agentProviders.id))
  return rows.map(toPublicProvider)
}

export async function listModelConfigs(database: AppDatabase): Promise<AgentModelConfig[]> {
  const rows = await database
    .select({
      model: agentModels,
      providerName: agentProviders.name,
      protocol: agentProviders.protocol,
    })
    .from(agentModels)
    .innerJoin(agentProviders, eq(agentModels.providerId, agentProviders.id))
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
    label: model.label,
    isReasoning: model.isReasoning,
    isDefault: model.isDefault,
    enabled: model.enabled,
    publicEnabled: model.publicEnabled,
    sortOrder: model.sortOrder,
    createdAt: model.createdAt,
  }))
}

export async function getAgentSettingsData(database: AppDatabase): Promise<AgentSettingsData> {
  // 顺序读取以兼容 PGlite 单连接串行约束
  const providers = await listProviders(database)
  const models = await listModelConfigs(database)
  const recentRuns = await database
    .select({
      id: agentRuns.id,
      conversationId: agentRuns.conversationId,
      model: agentRuns.model,
      stepCount: agentRuns.stepCount,
      inputTokens: agentRuns.inputTokens,
      outputTokens: agentRuns.outputTokens,
      stoppedBy: agentRuns.stoppedBy,
      createdAt: agentRuns.createdAt,
    })
    .from(agentRuns)
    .orderBy(desc(agentRuns.id))
    .limit(20)
  const quotaPolicy = await getAgentQuotaPolicy(database)
  const writingMemory = await getAgentWritingMemory(database)
  const todayGlobalUsage = await getTodayGlobalPublicUsage(database)
  const topPublicIps = await listTopPublicIps(database)
  const blockedIps = await listBlockedPublicIps(database)

  return {
    encryptionReady: hasEncryptionSecret(),
    providers,
    models,
    recentRuns,
    quotaPolicy,
    writingMemory,
    todayGlobalUsage,
    topPublicIps,
    blockedIps,
  }
}

export async function saveAgentProvider(
  database: AppDatabase,
  rawInput: unknown,
  options: { masterSecret?: string | null } = {},
): Promise<AgentProviderPublic> {
  const parsedResult = agentProviderInputSchema.safeParse(rawInput)
  if (!parsedResult.success) {
    throw new UserFacingError(parsedResult.error.issues[0]?.message ?? '请检查供应商配置后再试。')
  }
  const parsed = parsedResult.data
  const now = new Date().toISOString()

  if (parsed.id) {
    const [existing] = await database
      .select()
      .from(agentProviders)
      .where(eq(agentProviders.id, parsed.id))
      .limit(1)
    if (!existing) {
      throw new UserFacingError('找不到要更新的 AI 供应商。')
    }

    const nextKey = parsed.apiKey?.trim() || ''
    const encryptedApiKey = nextKey
      ? encryptStoredSecret(nextKey, AGENT_PROVIDER_SECRET_CONTEXT, options.masterSecret, {
          aad: `provider:${parsed.id}`,
        })
      : existing.encryptedApiKey
    const apiKeyMask = nextKey ? maskSecret(nextKey) : existing.apiKeyMask

    await database
      .update(agentProviders)
      .set({
        name: parsed.name,
        protocol: parsed.protocol,
        baseUrl: parsed.baseUrl || null,
        encryptedApiKey,
        apiKeyMask,
        enabled: parsed.enabled,
        statelessStore: parsed.statelessStore,
        updatedAt: now,
      })
      .where(eq(agentProviders.id, parsed.id))

    const [updated] = await database
      .select()
      .from(agentProviders)
      .where(eq(agentProviders.id, parsed.id))
      .limit(1)
    return toPublicProvider(updated!)
  }

  const apiKey = parsed.apiKey?.trim() || ''
  if (!apiKey) {
    throw new UserFacingError('新增 AI 供应商时必须填写 API Key。')
  }

  const providerId = randomUUID()
  const record = {
    id: providerId,
    name: parsed.name,
    protocol: parsed.protocol,
    baseUrl: parsed.baseUrl || null,
    encryptedApiKey: encryptStoredSecret(apiKey, AGENT_PROVIDER_SECRET_CONTEXT, options.masterSecret, {
      aad: `provider:${providerId}`,
    }),
    apiKeyMask: maskSecret(apiKey),
    enabled: parsed.enabled,
    statelessStore: parsed.statelessStore,
    createdAt: now,
    updatedAt: now,
  }

  await database.insert(agentProviders).values(record)
  return toPublicProvider(record)
}

export async function deleteAgentProvider(database: AppDatabase, id: string): Promise<boolean> {
  const deleted = await database
    .delete(agentProviders)
    .where(eq(agentProviders.id, id))
    .returning({ id: agentProviders.id })
  return deleted.length > 0
}

export async function probeAgentProviderModels(
  database: AppDatabase,
  input: {
    providerId?: string
    protocol: AgentProtocol
    baseUrl?: string
    apiKey?: string
  },
  options: { masterSecret?: string | null; fetchImpl?: typeof fetch } = {},
): Promise<UpstreamModelDiscovery> {
  let apiKey = input.apiKey?.trim() || ''
  let protocol = input.protocol
  let baseUrl = input.baseUrl?.trim() || ''

  if (input.providerId) {
    const [existing] = await database
      .select()
      .from(agentProviders)
      .where(eq(agentProviders.id, input.providerId))
      .limit(1)
    if (!existing) {
      return { ok: false, models: [], message: '找不到对应的 AI 供应商记录。' }
    }
    if (!apiKey) {
      const storedBaseUrl = (existing.baseUrl ?? '').trim()
      if (baseUrl && baseUrl !== storedBaseUrl) {
        return {
          ok: false,
          models: [],
          message: '更改 Base URL 后请重新填写 API Key 或先保存供应商配置再测试连接。',
        }
      }
      try {
        apiKey = decryptStoredSecret(
          existing.encryptedApiKey,
          AGENT_PROVIDER_SECRET_CONTEXT,
          options.masterSecret,
          { aad: `provider:${existing.id}` },
        )
      } catch (error) {
        return {
          ok: false,
          models: [],
          message: error instanceof Error ? error.message : '无法解密已保存的 API Key。',
        }
      }
    }
    if (!baseUrl && existing.baseUrl) baseUrl = existing.baseUrl
    protocol = input.protocol || existing.protocol
  }

  return fetchUpstreamModels(
    {
      protocol,
      baseURL: baseUrl || null,
      apiKey,
    },
    options.fetchImpl,
  )
}

export async function saveAgentModel(
  database: AppDatabase,
  rawInput: unknown,
): Promise<AgentModelConfig> {
  const parsedResult = agentModelInputSchema.safeParse(rawInput)
  if (!parsedResult.success) {
    throw new UserFacingError(parsedResult.error.issues[0]?.message ?? '请检查模型配置后再试。')
  }
  const parsed = parsedResult.data
  const [provider] = await database
    .select()
    .from(agentProviders)
    .where(eq(agentProviders.id, parsed.providerId))
    .limit(1)
  if (!provider) {
    throw new UserFacingError('关联的 AI 供应商不存在。')
  }

  const label = parsed.label.trim() || parsed.modelId
  const now = new Date().toISOString()

  const savedId = await database.transaction(async transaction => {
    const existingDefaults = await transaction
      .select({ id: agentModels.id })
      .from(agentModels)
      .where(eq(agentModels.isDefault, true))
      .limit(1)
    const shouldDefault = parsed.isDefault || existingDefaults.length === 0

    if (shouldDefault) {
      await transaction.update(agentModels).set({ isDefault: false })
    }

    if (parsed.id) {
      await transaction
        .update(agentModels)
        .set({
          modelId: parsed.modelId,
          label,
          isReasoning: parsed.isReasoning,
          isDefault: shouldDefault,
          enabled: shouldDefault ? true : parsed.enabled,
          publicEnabled: parsed.publicEnabled,
          sortOrder: parsed.sortOrder,
        })
        .where(eq(agentModels.id, parsed.id))
      return parsed.id
    }

    const id = randomUUID()
    await transaction
      .insert(agentModels)
      .values({
        id,
        providerId: parsed.providerId,
        modelId: parsed.modelId,
        label,
        isReasoning: parsed.isReasoning,
        isDefault: shouldDefault,
        enabled: shouldDefault ? true : parsed.enabled,
        publicEnabled: parsed.publicEnabled,
        sortOrder: parsed.sortOrder,
        createdAt: now,
      })
      .onConflictDoUpdate({
        target: [agentModels.providerId, agentModels.modelId],
        set: {
          label,
          isReasoning: parsed.isReasoning,
          enabled: shouldDefault ? true : parsed.enabled,
          publicEnabled: parsed.publicEnabled,
          ...(shouldDefault ? { isDefault: true } : {}),
        },
      })

    const [row] = await transaction
      .select({ id: agentModels.id })
      .from(agentModels)
      .where(and(eq(agentModels.providerId, parsed.providerId), eq(agentModels.modelId, parsed.modelId)))
      .limit(1)
    return row?.id ?? id
  })

  const all = await listModelConfigs(database)
  const match = all.find(item => item.id === savedId) ?? all.find(item => item.providerId === parsed.providerId && item.modelId === parsed.modelId)
  if (!match) {
    throw new UserFacingError('保存模型配置失败。')
  }
  return match
}

export async function importAgentModelsForProvider(
  database: AppDatabase,
  providerId: string,
  modelIds: string[],
): Promise<AgentModelConfig[]> {
  const uniqueIds = Array.from(new Set(modelIds.map(id => id.trim()).filter(Boolean)))
  if (uniqueIds.length === 0) return listModelConfigs(database)

  const [provider] = await database
    .select({ id: agentProviders.id })
    .from(agentProviders)
    .where(eq(agentProviders.id, providerId))
    .limit(1)
  if (!provider) throw new UserFacingError('关联的 AI 供应商不存在。')

  const now = new Date().toISOString()
  await database.transaction(async transaction => {
    const existingDefault = await transaction
      .select({ id: agentModels.id })
      .from(agentModels)
      .where(eq(agentModels.isDefault, true))
      .limit(1)
    let hasDefault = existingDefault.length > 0

    for (let index = 0; index < uniqueIds.length; index++) {
      const modelId = uniqueIds[index]
      const isDefault = !hasDefault && index === 0
      if (isDefault) hasDefault = true
      await transaction
        .insert(agentModels)
        .values({
          id: randomUUID(),
          providerId,
          modelId,
          label: modelId,
          isReasoning: false,
          isDefault,
          enabled: true,
          publicEnabled: false,
          sortOrder: index,
          createdAt: now,
        })
        .onConflictDoNothing({
          target: [agentModels.providerId, agentModels.modelId],
        })
    }
  })

  return listModelConfigs(database)
}

export async function updateAgentModelAvailability(
  database: AppDatabase,
  input: { id: string; enabled: boolean; publicEnabled: boolean },
): Promise<AgentModelConfig> {
  const [existing] = await database
    .select()
    .from(agentModels)
    .where(eq(agentModels.id, input.id))
    .limit(1)
  if (!existing) {
    throw new UserFacingError('找不到指定的模型配置。')
  }

  const nextEnabled = existing.isDefault ? true : input.enabled
  await database
    .update(agentModels)
    .set({
      enabled: nextEnabled,
      publicEnabled: nextEnabled ? input.publicEnabled : false,
    })
    .where(eq(agentModels.id, input.id))

  const all = await listModelConfigs(database)
  const updated = all.find(item => item.id === input.id)
  if (!updated) {
    throw new UserFacingError('更新模型状态失败。')
  }
  return updated
}

export async function setDefaultAgentModel(database: AppDatabase, id: string): Promise<boolean> {
  return database.transaction(async transaction => {
    const [target] = await transaction
      .select({ id: agentModels.id })
      .from(agentModels)
      .where(eq(agentModels.id, id))
      .limit(1)
    if (!target) return false

    await transaction.update(agentModels).set({ isDefault: false })
    await transaction
      .update(agentModels)
      .set({ isDefault: true, enabled: true })
      .where(eq(agentModels.id, id))
    return true
  })
}

export async function deleteAgentModel(database: AppDatabase, id: string): Promise<boolean> {
  return database.transaction(async transaction => {
    const [deleted] = await transaction
      .delete(agentModels)
      .where(eq(agentModels.id, id))
      .returning({ id: agentModels.id, isDefault: agentModels.isDefault })
    if (!deleted) return false

    if (deleted.isDefault) {
      const [fallback] = await transaction
        .select({ id: agentModels.id })
        .from(agentModels)
        .where(eq(agentModels.enabled, true))
        .orderBy(asc(agentModels.sortOrder), asc(agentModels.createdAt), asc(agentModels.id))
        .limit(1)
      if (fallback) {
        await transaction
          .update(agentModels)
          .set({ isDefault: true })
          .where(eq(agentModels.id, fallback.id))
      }
    }

    return true
  })
}

/** 按前端传入的模型标识（优先匹配模型记录 UUID，其次匹配 modelId，最后回退默认已启用模型）解析运行时模型与协议策略。 */
export async function resolveConfiguredModelTarget(
  database: AppDatabase,
  requestedModelKey?: string | null,
  options: { masterSecret?: string | null; publicOnly?: boolean } = {},
): Promise<ResolvedModelTarget | null> {
  const rows = await database
    .select({
      model: agentModels,
      provider: agentProviders,
    })
    .from(agentModels)
    .innerJoin(agentProviders, eq(agentModels.providerId, agentProviders.id))
    .orderBy(
      desc(agentModels.isDefault),
      asc(agentModels.sortOrder),
      asc(agentModels.createdAt),
      asc(agentModels.id),
    )

  const enabledRows = rows.filter(
    ({ model, provider }) => provider.enabled && model.enabled && (!options.publicOnly || model.publicEnabled),
  )
  if (enabledRows.length === 0) return null

  const normalizedKey = requestedModelKey?.trim()
  const matched =
    (normalizedKey
      ? enabledRows.find(({ model }) => model.id === normalizedKey || model.modelId === normalizedKey)
      : undefined) ?? enabledRows[0]

  const apiKey = decryptStoredSecret(
    matched.provider.encryptedApiKey,
    AGENT_PROVIDER_SECRET_CONTEXT,
    options.masterSecret,
    { aad: `provider:${matched.provider.id}` },
  )

  return {
    modelRecordId: matched.model.id,
    modelId: matched.model.modelId,
    providerId: matched.provider.id,
    providerName: matched.provider.name,
    protocol: matched.provider.protocol,
    isReasoning: matched.model.isReasoning,
    statelessStore: matched.provider.statelessStore,
    languageModel: createProtocolLanguageModel({
      protocol: matched.provider.protocol,
      apiKey,
      baseURL: matched.provider.baseUrl,
      modelId: matched.model.modelId,
    }),
    providerOptions: buildProviderOptions(matched.provider.protocol, {
      statelessStore: matched.provider.statelessStore,
      isReasoning: matched.model.isReasoning,
    }),
  }
}

export async function testRegisteredAgentModel(
  database: AppDatabase,
  modelRecordId: string,
  options: { masterSecret?: string | null; generateTextImpl?: Parameters<typeof testAgentModelConnection>[1] } = {},
): Promise<ModelConnectionTestResult> {
  const [row] = await database
    .select({
      model: agentModels,
      provider: agentProviders,
    })
    .from(agentModels)
    .innerJoin(agentProviders, eq(agentModels.providerId, agentProviders.id))
    .where(eq(agentModels.id, modelRecordId))
    .limit(1)

  if (!row) {
    return { ok: false, message: '找不到对应的已配置模型记录。' }
  }

  let apiKey: string
  try {
    apiKey = decryptStoredSecret(
      row.provider.encryptedApiKey,
      AGENT_PROVIDER_SECRET_CONTEXT,
      options.masterSecret,
      { aad: `provider:${row.provider.id}` },
    )
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : '无法解密供应商 API Key。',
    }
  }

  return testAgentModelConnection(
    {
      protocol: row.provider.protocol,
      apiKey,
      baseURL: row.provider.baseUrl,
      modelId: row.model.modelId,
      providerOptions: buildProviderOptions(row.provider.protocol, {
        statelessStore: row.provider.statelessStore,
        isReasoning: row.model.isReasoning,
      }),
    },
    options.generateTextImpl,
  )
}
