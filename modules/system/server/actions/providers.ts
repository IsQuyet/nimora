'use server'

import { z } from 'zod'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { revalidateAgentSettingsMutation, revalidateSystemSecurityMutation } from '@/lib/server/revalidate'
import { extractSafeErrorMessage, UserFacingError } from '@/lib/server/user-facing-error'
import {
  AGENT_PROTOCOLS,
  type AgentModelConfig,
  type AgentModelInput,
  type AgentProtocol,
  type AgentProviderInput,
  type AgentProviderPublic,
} from '@/modules/agent/model'
import type { ModelConnectionTestResult, UpstreamModelDiscovery } from '@/modules/agent/server/provider'
import {
  deleteAgentModel,
  deleteAgentProvider,
  importAgentModelsForProvider,
  listModelConfigs,
  listProviders,
  probeAgentProviderModels,
  saveAgentModel,
  saveAgentProvider,
  testRegisteredAgentModel,
} from '@/modules/agent/server/provider-store'
import { withAdmin } from '@/modules/auth/server/admin'
import { runAdminAction, type AdminActionError } from '@/modules/auth/server/admin-action'

const uuidParamSchema = z.string().uuid()

const fetchProviderModelsSchema = z.object({
  providerId: z.string().uuid().optional(),
  protocol: z.enum(AGENT_PROTOCOLS),
  baseUrl: z.string().trim().max(500).optional(),
  apiKey: z.string().trim().max(500).optional(),
})

function withAdminProviderDatabase<T>(operation: (database: AppDatabase) => Promise<T> | T) {
  return withAdmin(() => withDatabase(operation))
}

function revalidateProviderChanges() {
  revalidateSystemSecurityMutation()
  revalidateAgentSettingsMutation()
}

export type SystemProviderState = {
  providers: AgentProviderPublic[]
  models: AgentModelConfig[]
}

export type SystemProviderMutationResult =
  | { status: 'success'; providers: AgentProviderPublic[]; models: AgentModelConfig[]; message?: string }
  | AdminActionError

export type SaveSystemProviderResult =
  | {
      status: 'success'
      provider: AgentProviderPublic
      providers: AgentProviderPublic[]
      models: AgentModelConfig[]
    }
  | AdminActionError

export type SaveSystemModelResult =
  | {
      status: 'success'
      model: AgentModelConfig
      providers: AgentProviderPublic[]
      models: AgentModelConfig[]
    }
  | AdminActionError

async function loadProviderState(database: AppDatabase): Promise<SystemProviderState> {
  const providers = await listProviders(database)
  const models = await listModelConfigs(database)
  return { providers, models }
}

async function runSystemProviderMutation<Success extends { status: 'success' }>(
  errorLog: string,
  operation: (database: AppDatabase) => Promise<Success>,
): Promise<Success | AdminActionError> {
  const t = getMessages(await getRequestLocale())
  return runAdminAction(
    withAdminProviderDatabase,
    {
      unauthorizedMessage: t.common.adminRequired,
      errorLog,
      errorMessage: t.common.tryAgain,
    },
    async database => {
      try {
        const outcome = await operation(database)
        revalidateProviderChanges()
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

export async function saveSystemProviderAction(
  input: AgentProviderInput,
): Promise<SaveSystemProviderResult> {
  return runSystemProviderMutation('[system:providers] Failed to save AI provider:', async database => {
    const provider = await saveAgentProvider(database, {
      ...input,
      statelessStore: false,
    })
    const state = await loadProviderState(database)
    return { status: 'success' as const, provider, ...state }
  })
}

export async function deleteSystemProviderAction(
  providerId: string,
): Promise<SystemProviderMutationResult> {
  const t = getMessages(await getRequestLocale())
  return runSystemProviderMutation('[system:providers] Failed to delete AI provider:', async database => {
    const parsedId = uuidParamSchema.safeParse(providerId)
    if (!parsedId.success) throw new UserFacingError(t.common.operationFailed)
    await deleteAgentProvider(database, parsedId.data)
    const state = await loadProviderState(database)
    return { status: 'success' as const, ...state, message: t.agentSettings.providerDeleted }
  })
}

export async function fetchSystemProviderModelsAction(input: {
  providerId?: string
  protocol: AgentProtocol
  baseUrl?: string
  apiKey?: string
}): Promise<UpstreamModelDiscovery & { signInRequired?: boolean }> {
  const t = getMessages(await getRequestLocale())
  const result = await withAdminProviderDatabase(database => {
    const parsed = fetchProviderModelsSchema.safeParse(input)
    if (!parsed.success) {
      return {
        ok: false,
        models: [] as string[],
        message: parsed.error.issues[0]?.message ?? 'Invalid provider parameters.',
      }
    }
    return probeAgentProviderModels(database, parsed.data)
  })
  if (!result.authorized) {
    return { ok: false, models: [], message: t.common.adminRequired, signInRequired: true }
  }
  return result.value
}

export async function importSystemModelsAction(input: {
  providerId: string
  modelIds: string[]
}): Promise<SystemProviderMutationResult> {
  const t = getMessages(await getRequestLocale())
  return runSystemProviderMutation('[system:providers] Failed to import AI models:', async database => {
    const parsedId = uuidParamSchema.safeParse(input?.providerId)
    if (!parsedId.success || !Array.isArray(input?.modelIds)) {
      throw new UserFacingError(t.common.operationFailed)
    }
    await importAgentModelsForProvider(database, parsedId.data, input.modelIds)
    const state = await loadProviderState(database)
    return { status: 'success' as const, ...state, message: t.agentSettings.modelsImported }
  })
}

export async function saveSystemModelAction(
  input: AgentModelInput,
): Promise<SaveSystemModelResult> {
  return runSystemProviderMutation('[system:providers] Failed to save AI model:', async database => {
    const model = await saveAgentModel(database, input)
    const state = await loadProviderState(database)
    return { status: 'success' as const, model, ...state }
  })
}

export async function deleteSystemModelAction(
  modelId: string,
): Promise<SystemProviderMutationResult> {
  const t = getMessages(await getRequestLocale())
  return runSystemProviderMutation('[system:providers] Failed to delete AI model:', async database => {
    const parsedId = uuidParamSchema.safeParse(modelId)
    if (!parsedId.success) throw new UserFacingError(t.common.operationFailed)
    await deleteAgentModel(database, parsedId.data)
    const state = await loadProviderState(database)
    return { status: 'success' as const, ...state, message: t.agentSettings.modelRemoved }
  })
}

export async function testSystemModelAction(
  modelId: string,
): Promise<ModelConnectionTestResult & { signInRequired?: boolean }> {
  const t = getMessages(await getRequestLocale())
  const result = await withAdminProviderDatabase(database => {
    const parsedId = uuidParamSchema.safeParse(modelId)
    if (!parsedId.success) {
      return { ok: false, message: t.common.operationFailed }
    }
    return testRegisteredAgentModel(database, parsedId.data)
  })
  if (!result.authorized) {
    return { ok: false, message: t.common.adminRequired, signInRequired: true }
  }
  return result.value
}
