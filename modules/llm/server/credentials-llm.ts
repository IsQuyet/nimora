import 'server-only'
import { randomUUID } from 'node:crypto'
import type { LanguageModel } from 'ai'
import { and, asc, desc, eq } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { UserFacingError } from '@/lib/server/user-facing-error'
import {
  decryptStoredSecret,
  encryptStoredSecret,
  maskSecret,
} from '@/modules/auth/server/secret-crypto'
import {
  llmModelInputSchema,
  llmProviderInputSchema,
  type LlmModelConfig,
  type LlmModelOption,
  type LlmProtocol,
  type LlmProviderPublic,
  type LlmProviderSummary,
} from '../model'
import {
  createProtocolLanguageModel,
  fetchUpstreamModels,
  testLlmModelConnection,
  type ModelConnectionTestResult,
  type UpstreamModelDiscovery,
} from './protocol'
import { llmModels, llmProviders } from './schema'

export const LLM_PROVIDER_SECRET_CONTEXT = 'llm:provider:v1'

export function buildLlmProviderSecretAad(providerId: string): string {
  return `provider:${providerId}`
}

export type OpenAIProviderStepOptions = {
  openai: {
    forceReasoning?: true
  }
}

export type ResolvedModelTarget = {
  modelRecordId: string
  modelId: string
  providerId: string
  providerName: string
  protocol: LlmProtocol
  isReasoning: boolean
  languageModel: LanguageModel
  providerOptions?: OpenAIProviderStepOptions
}

function toPublicProvider(row: typeof llmProviders.$inferSelect): LlmProviderPublic {
  return {
    id: row.id,
    name: row.name,
    protocol: row.protocol,
    baseUrl: row.baseUrl ?? '',
    hasApiKey: Boolean(row.encryptedApiKey),
    apiKeyMask: row.apiKeyMask,
    enabled: row.enabled,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function buildProviderOptions(
  protocol: LlmProtocol,
  options: { isReasoning: boolean },
): OpenAIProviderStepOptions | undefined {
  if (protocol !== 'openai-responses') return undefined
  if (!options.isReasoning) return undefined
  return { openai: { forceReasoning: true } }
}

export async function listProviders(database: AppDatabase): Promise<LlmProviderPublic[]> {
  const rows = await database
    .select()
    .from(llmProviders)
    .orderBy(asc(llmProviders.createdAt), asc(llmProviders.id))
  return rows.map(toPublicProvider)
}

/** 返回最小供应商摘要（仅 id/name/enabled），供非凭据策略页判断所属供应商是否启用。 */
export async function listProviderSummaries(database: AppDatabase): Promise<LlmProviderSummary[]> {
  return database
    .select({
      id: llmProviders.id,
      name: llmProviders.name,
      enabled: llmProviders.enabled,
    })
    .from(llmProviders)
    .orderBy(asc(llmProviders.createdAt), asc(llmProviders.id))
}

export async function listModelConfigs(database: AppDatabase): Promise<LlmModelConfig[]> {
  const rows = await database
    .select({
      model: llmModels,
      providerName: llmProviders.name,
      protocol: llmProviders.protocol,
    })
    .from(llmModels)
    .innerJoin(llmProviders, eq(llmModels.providerId, llmProviders.id))
    .orderBy(
      desc(llmModels.isDefault),
      asc(llmModels.sortOrder),
      asc(llmModels.createdAt),
      asc(llmModels.id),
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

/** 查询当前已启用供应商下的可用模型（可在 SQL 层直接按公开白名单过滤）。 */
export async function listEnabledModelOptions(
  database: AppDatabase,
  options: { publicOnly?: boolean } = {},
): Promise<LlmModelOption[]> {
  const conditions = [eq(llmProviders.enabled, true), eq(llmModels.enabled, true)]
  if (options.publicOnly) {
    conditions.push(eq(llmModels.publicEnabled, true))
  }

  const rows = await database
    .select({
      model: llmModels,
      providerName: llmProviders.name,
      protocol: llmProviders.protocol,
    })
    .from(llmModels)
    .innerJoin(llmProviders, eq(llmModels.providerId, llmProviders.id))
    .where(and(...conditions))
    .orderBy(
      desc(llmModels.isDefault),
      asc(llmModels.sortOrder),
      asc(llmModels.createdAt),
      asc(llmModels.id),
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

export async function countEnabledPublicModels(database: Pick<AppDatabase, 'select'>): Promise<number> {
  const rows = await database
    .select({ id: llmModels.id })
    .from(llmModels)
    .innerJoin(llmProviders, eq(llmModels.providerId, llmProviders.id))
    .where(
      and(
        eq(llmProviders.enabled, true),
        eq(llmModels.enabled, true),
        eq(llmModels.publicEnabled, true),
      ),
    )
  return rows.length
}

export async function saveLlmProvider(
  database: AppDatabase,
  rawInput: unknown,
  options: { masterSecret?: string | null } = {},
): Promise<LlmProviderPublic> {
  const parsedResult = llmProviderInputSchema.safeParse(rawInput)
  if (!parsedResult.success) {
    throw new UserFacingError(parsedResult.error.issues[0]?.message ?? '请检查供应商配置后再试。')
  }
  const parsed = parsedResult.data
  const now = new Date().toISOString()

  if (parsed.id) {
    const [existing] = await database
      .select()
      .from(llmProviders)
      .where(eq(llmProviders.id, parsed.id))
      .limit(1)
    if (!existing) {
      throw new UserFacingError('找不到要更新的 AI 供应商。')
    }

    const nextKey = parsed.apiKey?.trim() || ''
    const encryptedApiKey = nextKey
      ? encryptStoredSecret(nextKey, LLM_PROVIDER_SECRET_CONTEXT, options.masterSecret, {
          aad: buildLlmProviderSecretAad(parsed.id),
        })
      : existing.encryptedApiKey
    const apiKeyMask = nextKey ? maskSecret(nextKey) : existing.apiKeyMask

    await database
      .update(llmProviders)
      .set({
        name: parsed.name,
        protocol: parsed.protocol,
        baseUrl: parsed.baseUrl || null,
        encryptedApiKey,
        apiKeyMask,
        enabled: parsed.enabled,
        updatedAt: now,
      })
      .where(eq(llmProviders.id, parsed.id))

    const [updated] = await database
      .select()
      .from(llmProviders)
      .where(eq(llmProviders.id, parsed.id))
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
    encryptedApiKey: encryptStoredSecret(apiKey, LLM_PROVIDER_SECRET_CONTEXT, options.masterSecret, {
      aad: buildLlmProviderSecretAad(providerId),
    }),
    apiKeyMask: maskSecret(apiKey),
    enabled: parsed.enabled,
    createdAt: now,
    updatedAt: now,
  }

  await database.insert(llmProviders).values(record)
  return toPublicProvider(record)
}

export async function deleteLlmProvider(database: AppDatabase, id: string): Promise<boolean> {
  const deleted = await database
    .delete(llmProviders)
    .where(eq(llmProviders.id, id))
    .returning({ id: llmProviders.id })
  return deleted.length > 0
}

export async function probeLlmProviderModels(
  database: AppDatabase,
  input: {
    providerId?: string
    protocol: LlmProtocol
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
      .from(llmProviders)
      .where(eq(llmProviders.id, input.providerId))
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
          LLM_PROVIDER_SECRET_CONTEXT,
          options.masterSecret,
          { aad: buildLlmProviderSecretAad(existing.id) },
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

export async function saveLlmModel(
  database: AppDatabase,
  rawInput: unknown,
): Promise<LlmModelConfig> {
  const parsedResult = llmModelInputSchema.safeParse(rawInput)
  if (!parsedResult.success) {
    throw new UserFacingError(parsedResult.error.issues[0]?.message ?? '请检查模型配置后再试。')
  }
  const parsed = parsedResult.data
  const [provider] = await database
    .select()
    .from(llmProviders)
    .where(eq(llmProviders.id, parsed.providerId))
    .limit(1)
  if (!provider) {
    throw new UserFacingError('关联的 AI 供应商不存在。')
  }

  const label = parsed.label.trim() || parsed.modelId
  const now = new Date().toISOString()

  const savedId = await database.transaction(async transaction => {
    const existingDefaults = await transaction
      .select({ id: llmModels.id })
      .from(llmModels)
      .where(eq(llmModels.isDefault, true))
      .limit(1)
    const shouldDefault = parsed.isDefault || existingDefaults.length === 0

    if (shouldDefault) {
      await transaction.update(llmModels).set({ isDefault: false }).where(eq(llmModels.isDefault, true))
    }

    if (parsed.id) {
      await transaction
        .update(llmModels)
        .set({
          modelId: parsed.modelId,
          label,
          isReasoning: parsed.isReasoning,
          isDefault: shouldDefault,
          enabled: shouldDefault ? true : parsed.enabled,
          publicEnabled: parsed.publicEnabled,
          sortOrder: parsed.sortOrder,
        })
        .where(eq(llmModels.id, parsed.id))
      return parsed.id
    }

    const id = randomUUID()
    await transaction
      .insert(llmModels)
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
        target: [llmModels.providerId, llmModels.modelId],
        set: {
          label,
          isReasoning: parsed.isReasoning,
          enabled: shouldDefault ? true : parsed.enabled,
          publicEnabled: parsed.publicEnabled,
          ...(shouldDefault ? { isDefault: true } : {}),
        },
      })

    const [row] = await transaction
      .select({ id: llmModels.id })
      .from(llmModels)
      .where(and(eq(llmModels.providerId, parsed.providerId), eq(llmModels.modelId, parsed.modelId)))
      .limit(1)
    return row?.id ?? id
  })

  const all = await listModelConfigs(database)
  const match =
    all.find(item => item.id === savedId) ??
    all.find(item => item.providerId === parsed.providerId && item.modelId === parsed.modelId)
  if (!match) {
    throw new UserFacingError('保存模型配置失败。')
  }
  return match
}

export async function importLlmModelsForProvider(
  database: AppDatabase,
  providerId: string,
  modelIds: string[],
): Promise<LlmModelConfig[]> {
  const uniqueIds = Array.from(new Set(modelIds.map(id => id.trim()).filter(Boolean)))
  if (uniqueIds.length === 0) return listModelConfigs(database)

  const [provider] = await database
    .select({ id: llmProviders.id })
    .from(llmProviders)
    .where(eq(llmProviders.id, providerId))
    .limit(1)
  if (!provider) throw new UserFacingError('关联的 AI 供应商不存在。')

  const now = new Date().toISOString()
  await database.transaction(async transaction => {
    const existingDefault = await transaction
      .select({ id: llmModels.id })
      .from(llmModels)
      .where(eq(llmModels.isDefault, true))
      .limit(1)
    let hasDefault = existingDefault.length > 0

    for (let index = 0; index < uniqueIds.length; index++) {
      const modelId = uniqueIds[index]
      const isDefault = !hasDefault && index === 0
      if (isDefault) hasDefault = true
      await transaction
        .insert(llmModels)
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
          target: [llmModels.providerId, llmModels.modelId],
        })
    }
  })

  return listModelConfigs(database)
}

export async function updateLlmModelAvailability(
  database: AppDatabase,
  input: { id: string; enabled: boolean; publicEnabled: boolean },
): Promise<LlmModelConfig> {
  const [existing] = await database
    .select()
    .from(llmModels)
    .where(eq(llmModels.id, input.id))
    .limit(1)
  if (!existing) {
    throw new UserFacingError('找不到指定的模型配置。')
  }

  const nextEnabled = existing.isDefault ? true : input.enabled
  await database
    .update(llmModels)
    .set({
      enabled: nextEnabled,
      publicEnabled: nextEnabled ? input.publicEnabled : false,
    })
    .where(eq(llmModels.id, input.id))

  const all = await listModelConfigs(database)
  const updated = all.find(item => item.id === input.id)
  if (!updated) {
    throw new UserFacingError('更新模型状态失败。')
  }
  return updated
}

export async function setDefaultLlmModel(database: AppDatabase, id: string): Promise<boolean> {
  return database.transaction(async transaction => {
    const [target] = await transaction
      .select({ id: llmModels.id })
      .from(llmModels)
      .where(eq(llmModels.id, id))
      .limit(1)
    if (!target) return false

    await transaction.update(llmModels).set({ isDefault: false }).where(eq(llmModels.isDefault, true))
    await transaction
      .update(llmModels)
      .set({ isDefault: true, enabled: true })
      .where(eq(llmModels.id, id))
    return true
  })
}

export async function deleteLlmModel(database: AppDatabase, id: string): Promise<boolean> {
  return database.transaction(async transaction => {
    const [deleted] = await transaction
      .delete(llmModels)
      .where(eq(llmModels.id, id))
      .returning({ id: llmModels.id, isDefault: llmModels.isDefault })
    if (!deleted) return false

    if (deleted.isDefault) {
      const [fallback] = await transaction
        .select({ id: llmModels.id })
        .from(llmModels)
        .where(eq(llmModels.enabled, true))
        .orderBy(asc(llmModels.sortOrder), asc(llmModels.createdAt), asc(llmModels.id))
        .limit(1)
      if (fallback) {
        await transaction
          .update(llmModels)
          .set({ isDefault: true })
          .where(eq(llmModels.id, fallback.id))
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
      model: llmModels,
      provider: llmProviders,
    })
    .from(llmModels)
    .innerJoin(llmProviders, eq(llmModels.providerId, llmProviders.id))
    .orderBy(
      desc(llmModels.isDefault),
      asc(llmModels.sortOrder),
      asc(llmModels.createdAt),
      asc(llmModels.id),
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
    LLM_PROVIDER_SECRET_CONTEXT,
    options.masterSecret,
    { aad: buildLlmProviderSecretAad(matched.provider.id) },
  )

  return {
    modelRecordId: matched.model.id,
    modelId: matched.model.modelId,
    providerId: matched.provider.id,
    providerName: matched.provider.name,
    protocol: matched.provider.protocol,
    isReasoning: matched.model.isReasoning,
    languageModel: createProtocolLanguageModel({
      protocol: matched.provider.protocol,
      apiKey,
      baseURL: matched.provider.baseUrl,
      modelId: matched.model.modelId,
    }),
    providerOptions: buildProviderOptions(matched.provider.protocol, {
      isReasoning: matched.model.isReasoning,
    }),
  }
}

export async function testRegisteredLlmModel(
  database: AppDatabase,
  modelRecordId: string,
  options: { masterSecret?: string | null; generateTextImpl?: Parameters<typeof testLlmModelConnection>[1] } = {},
): Promise<ModelConnectionTestResult> {
  const [row] = await database
    .select({
      model: llmModels,
      provider: llmProviders,
    })
    .from(llmModels)
    .innerJoin(llmProviders, eq(llmModels.providerId, llmProviders.id))
    .where(eq(llmModels.id, modelRecordId))
    .limit(1)

  if (!row) {
    return { ok: false, message: '找不到对应的已配置模型记录。' }
  }

  let apiKey: string
  try {
    apiKey = decryptStoredSecret(
      row.provider.encryptedApiKey,
      LLM_PROVIDER_SECRET_CONTEXT,
      options.masterSecret,
      { aad: buildLlmProviderSecretAad(row.provider.id) },
    )
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : '无法解密供应商 API Key。',
    }
  }

  return testLlmModelConnection(
    {
      protocol: row.provider.protocol,
      apiKey,
      baseURL: row.provider.baseUrl,
      modelId: row.model.modelId,
      providerOptions: buildProviderOptions(row.provider.protocol, {
        isReasoning: row.model.isReasoning,
      }),
    },
    options.generateTextImpl,
  )
}
