'use server'

import { z } from 'zod'
import { getMessages } from '@/lib/i18n'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { revalidateAgentSettingsMutation, revalidateSystemSecurityMutation } from '@/lib/server/revalidate'
import { extractSafeErrorMessage, UserFacingError } from '@/lib/server/user-facing-error'
import { withAdmin } from '@/modules/auth/server/admin'
import { runAdminAction, type AdminActionError } from '@/modules/auth/server/admin-action'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import {
  LLM_PROTOCOLS,
  type LlmModelConfig,
  type LlmModelInput,
  type LlmProtocol,
  type LlmProviderInput,
  type LlmProviderPublic,
} from '../../model'
import {
  deleteLlmModel,
  deleteLlmProvider,
  importLlmModelsForProvider,
  listModelConfigs,
  listProviders,
  probeLlmProviderModels,
  saveLlmModel,
  saveLlmProvider,
  setDefaultLlmModel,
  testRegisteredLlmModel,
  updateLlmModelAvailability,
} from '../credentials-llm'
import type { ModelConnectionTestResult, UpstreamModelDiscovery } from '../protocol'

const uuidParamSchema = z.string().uuid()

const fetchProviderModelsSchema = z.object({
  providerId: z.string().uuid().optional(),
  protocol: z.enum(LLM_PROTOCOLS),
  baseUrl: z.string().trim().max(500).optional(),
  apiKey: z.string().trim().max(500).optional(),
})

const modelAvailabilitySchema = z.object({
  id: z.string().uuid(),
  enabled: z.boolean(),
  publicEnabled: z.boolean(),
}).strict()

function withAdminLlmDatabase<T>(operation: (database: AppDatabase) => Promise<T> | T) {
  return withAdmin(() => withDatabase(operation))
}

function revalidateLlmChanges() {
  revalidateSystemSecurityMutation()
  revalidateAgentSettingsMutation()
}

export type LlmProviderState = {
  providers: LlmProviderPublic[]
  models: LlmModelConfig[]
}

export type LlmProviderMutationResult =
  | { status: 'success'; providers: LlmProviderPublic[]; models: LlmModelConfig[]; message?: string }
  | AdminActionError

export type SaveLlmProviderResult =
  | {
      status: 'success'
      provider: LlmProviderPublic
      providers: LlmProviderPublic[]
      models: LlmModelConfig[]
    }
  | AdminActionError

export type SaveLlmModelResult =
  | {
      status: 'success'
      model: LlmModelConfig
      providers: LlmProviderPublic[]
      models: LlmModelConfig[]
    }
  | AdminActionError

async function loadLlmState(database: AppDatabase): Promise<LlmProviderState> {
  const providers = await listProviders(database)
  const models = await listModelConfigs(database)
  return { providers, models }
}

async function runLlmMutation<Success extends { status: 'success' }>(
  errorLog: string,
  operation: (database: AppDatabase) => Promise<Success>,
): Promise<Success | AdminActionError> {
  const t = getMessages(await getRequestLocale())
  return runAdminAction(
    withAdminLlmDatabase,
    {
      unauthorizedMessage: t.common.adminRequired,
      errorLog,
      errorMessage: t.common.tryAgain,
    },
    async database => {
      try {
        const outcome = await operation(database)
        revalidateLlmChanges()
        return outcome
      } catch (error) {
        const safeMessage = extractSafeErrorMessage(error)
        if (safeMessage) {
          return { status: 'error' as const, message: safeMessage }
        }
        throw error
      }
    },
  )
}

export async function saveLlmProviderAction(
  input: LlmProviderInput,
): Promise<SaveLlmProviderResult> {
  return runLlmMutation('[llm:providers] Failed to save AI provider:', async database => {
    const provider = await saveLlmProvider(database, input)
    const state = await loadLlmState(database)
    return { status: 'success' as const, provider, ...state }
  })
}

export async function deleteLlmProviderAction(
  providerId: string,
): Promise<LlmProviderMutationResult> {
  const t = getMessages(await getRequestLocale())
  return runLlmMutation('[llm:providers] Failed to delete AI provider:', async database => {
    const parsedId = uuidParamSchema.safeParse(providerId)
    if (!parsedId.success) throw new UserFacingError(t.common.operationFailed)
    await deleteLlmProvider(database, parsedId.data)
    const state = await loadLlmState(database)
    return { status: 'success' as const, ...state, message: t.agentSettings.providerDeleted }
  })
}

export async function fetchLlmProviderModelsAction(input: {
  providerId?: string
  protocol: LlmProtocol
  baseUrl?: string
  apiKey?: string
}): Promise<UpstreamModelDiscovery & { signInRequired?: boolean }> {
  const t = getMessages(await getRequestLocale())
  const result = await withAdminLlmDatabase(database => {
    const parsed = fetchProviderModelsSchema.safeParse(input)
    if (!parsed.success) {
      return {
        ok: false,
        models: [] as string[],
        message: parsed.error.issues[0]?.message ?? 'Invalid provider parameters.',
      }
    }
    return probeLlmProviderModels(database, parsed.data)
  })
  if (!result.authorized) {
    return { ok: false, models: [], message: t.common.adminRequired, signInRequired: true }
  }
  return result.value
}

export async function importLlmModelsAction(input: {
  providerId: string
  modelIds: string[]
}): Promise<LlmProviderMutationResult> {
  const t = getMessages(await getRequestLocale())
  return runLlmMutation('[llm:providers] Failed to import AI models:', async database => {
    const parsedId = uuidParamSchema.safeParse(input?.providerId)
    if (!parsedId.success || !Array.isArray(input?.modelIds)) {
      throw new UserFacingError(t.common.operationFailed)
    }
    await importLlmModelsForProvider(database, parsedId.data, input.modelIds)
    const state = await loadLlmState(database)
    return { status: 'success' as const, ...state, message: t.agentSettings.modelsImported }
  })
}

export async function saveLlmModelAction(
  input: LlmModelInput,
): Promise<SaveLlmModelResult> {
  return runLlmMutation('[llm:providers] Failed to save AI model:', async database => {
    const model = await saveLlmModel(database, input)
    const state = await loadLlmState(database)
    return { status: 'success' as const, model, ...state }
  })
}

export async function deleteLlmModelAction(
  modelId: string,
): Promise<LlmProviderMutationResult> {
  const t = getMessages(await getRequestLocale())
  return runLlmMutation('[llm:providers] Failed to delete AI model:', async database => {
    const parsedId = uuidParamSchema.safeParse(modelId)
    if (!parsedId.success) throw new UserFacingError(t.common.operationFailed)
    await deleteLlmModel(database, parsedId.data)
    const state = await loadLlmState(database)
    return { status: 'success' as const, ...state, message: t.agentSettings.modelRemoved }
  })
}

export async function updateLlmModelAvailabilityAction(input: {
  id: string
  enabled: boolean
  publicEnabled: boolean
}): Promise<SaveLlmModelResult> {
  const t = getMessages(await getRequestLocale())
  return runLlmMutation('[llm:models] Failed to update AI model availability:', async database => {
    const parsed = modelAvailabilitySchema.safeParse(input)
    if (!parsed.success) throw new UserFacingError(t.common.operationFailed)
    const model = await updateLlmModelAvailability(database, parsed.data)
    const state = await loadLlmState(database)
    return { status: 'success' as const, model, ...state }
  })
}

export async function setDefaultLlmModelAction(modelId: string): Promise<LlmProviderMutationResult> {
  const t = getMessages(await getRequestLocale())
  return runLlmMutation('[llm:models] Failed to update default AI model:', async database => {
    const parsedId = uuidParamSchema.safeParse(modelId)
    if (!parsedId.success) throw new UserFacingError(t.common.operationFailed)
    await setDefaultLlmModel(database, parsedId.data)
    const state = await loadLlmState(database)
    return { status: 'success' as const, ...state, message: t.agentSettings.defaultModelSet }
  })
}

export async function testLlmModelAction(
  modelId: string,
): Promise<ModelConnectionTestResult & { signInRequired?: boolean }> {
  const t = getMessages(await getRequestLocale())
  const result = await withAdminLlmDatabase(database => {
    const parsedId = uuidParamSchema.safeParse(modelId)
    if (!parsedId.success) {
      return { ok: false, message: t.common.operationFailed }
    }
    return testRegisteredLlmModel(database, parsedId.data)
  })
  if (!result.authorized) {
    return { ok: false, message: t.common.adminRequired, signInRequired: true }
  }
  return result.value
}
