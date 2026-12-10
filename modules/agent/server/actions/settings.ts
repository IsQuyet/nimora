'use server'

import { z } from 'zod'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { revalidateAgentSettingsMutation } from '@/lib/server/revalidate'
import { extractSafeErrorMessage, UserFacingError } from '@/lib/server/user-facing-error'
import { runAdminAction } from '@/modules/auth/server/admin-action'
import { withAdmin } from '@/modules/auth/server/admin'
import {
  AGENT_PROTOCOLS,
  type AgentModelConfig,
  type AgentModelInput,
  type AgentProtocol,
  type AgentProviderInput,
  type AgentProviderPublic,
  type AgentQuotaPolicyInput,
  type AgentSettingsData,
} from '../../model'
import type { UpstreamModelDiscovery } from '../provider'
import {
  deleteAgentModel,
  deleteAgentProvider,
  getAgentSettingsData,
  importAgentModelsForProvider,
  probeAgentProviderModels,
  saveAgentModel,
  saveAgentProvider,
  setDefaultAgentModel,
  updateAgentModelAvailability,
} from '../provider-store'
import {
  blockPublicIp,
  resetTodayPublicUsage,
  saveAgentQuotaPolicy,
  saveAgentWritingMemory,
  unblockPublicIp,
} from '../quota-store'

type ActionError = { status: 'error'; message: string; signInRequired?: boolean }

function revalidateAgentPaths() {
  revalidateAgentSettingsMutation()
}

function withAdminAgentDatabase<T>(operation: (database: AppDatabase) => Promise<T> | T) {
  return withAdmin(() => withDatabase(operation))
}

export type AgentSettingsActionResult =
  | { status: 'success'; settings: AgentSettingsData; message?: string }
  | ActionError

export type SaveAgentProviderResult =
  | { status: 'success'; provider: AgentProviderPublic; settings: AgentSettingsData }
  | ActionError

export type SaveAgentModelResult =
  | { status: 'success'; model: AgentModelConfig; settings: AgentSettingsData }
  | ActionError

async function runAgentMutation<Success extends { status: 'success' }>(
  errorLog: string,
  operation: (database: AppDatabase) => Promise<Success>,
): Promise<Success | ActionError> {
  const t = getMessages(await getRequestLocale())
  return runAdminAction(
    withAdminAgentDatabase,
    {
      unauthorizedMessage: t.comments.adminRequired,
      errorLog,
      errorMessage: t.common.tryAgain,
    },
    async database => {
      try {
        const outcome = await operation(database)
        revalidateAgentPaths()
        return outcome
      } catch (error) {
        const safeMessage = extractSafeErrorMessage(error)
        if (safeMessage) {
          return {
            status: 'error' as const,
            message: safeMessage,
          }
        }
        throw error
      }
    },
  )
}

export async function saveAgentProviderAction(
  input: AgentProviderInput,
): Promise<SaveAgentProviderResult> {
  return runAgentMutation('[agent:settings] Failed to save AI provider:', async database => {
    const provider = await saveAgentProvider(database, input)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, provider, settings }
  })
}

const uuidParamSchema = z.string().uuid()

export async function deleteAgentProviderAction(providerId: string): Promise<AgentSettingsActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAgentMutation('[agent:settings] Failed to delete AI provider:', async database => {
    const parsedId = uuidParamSchema.safeParse(providerId)
    if (!parsedId.success) throw new UserFacingError(t.common.operationFailed)
    await deleteAgentProvider(database, parsedId.data)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, settings, message: t.agentSettings.providerDeleted }
  })
}

const testAgentProviderSchema = z.object({
  providerId: z.string().uuid().optional(),
  protocol: z.enum(AGENT_PROTOCOLS),
  baseUrl: z.string().trim().max(500).optional(),
  apiKey: z.string().trim().max(500).optional(),
})

export async function testAgentProviderAction(input: {
  providerId?: string
  protocol: AgentProtocol
  baseUrl?: string
  apiKey?: string
}): Promise<UpstreamModelDiscovery & { signInRequired?: boolean }> {
  const t = getMessages(await getRequestLocale())
  const result = await withAdminAgentDatabase(database => {
    const parsed = testAgentProviderSchema.safeParse(input)
    if (!parsed.success) {
      return {
        ok: false,
        models: [] as string[],
        message: parsed.error.issues[0]?.message ?? 'Invalid provider test parameters.',
      }
    }
    return probeAgentProviderModels(database, parsed.data)
  })
  if (!result.authorized) {
    return { ok: false, models: [], message: t.comments.adminRequired, signInRequired: true }
  }
  return result.value
}

export async function importAgentModelsAction(input: {
  providerId: string
  modelIds: string[]
}): Promise<AgentSettingsActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAgentMutation('[agent:settings] Failed to import AI models:', async database => {
    const parsedId = uuidParamSchema.safeParse(input?.providerId)
    if (!parsedId.success || !Array.isArray(input?.modelIds)) {
      throw new UserFacingError(t.common.operationFailed)
    }
    await importAgentModelsForProvider(database, parsedId.data, input.modelIds)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, settings, message: t.agentSettings.modelsImported }
  })
}

export async function saveAgentModelAction(input: AgentModelInput): Promise<SaveAgentModelResult> {
  return runAgentMutation('[agent:settings] Failed to save AI model config:', async database => {
    const model = await saveAgentModel(database, input)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, model, settings }
  })
}

const modelAvailabilitySchema = z.object({
  id: z.string().uuid(),
  enabled: z.boolean(),
  publicEnabled: z.boolean(),
}).strict()

export async function updateAgentModelAvailabilityAction(input: {
  id: string
  enabled: boolean
  publicEnabled: boolean
}): Promise<SaveAgentModelResult> {
  const t = getMessages(await getRequestLocale())
  return runAgentMutation('[agent:settings] Failed to update AI model availability:', async database => {
    const parsed = modelAvailabilitySchema.safeParse(input)
    if (!parsed.success) throw new UserFacingError(t.common.operationFailed)
    const model = await updateAgentModelAvailability(database, parsed.data)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, model, settings }
  })
}

export async function setDefaultAgentModelAction(modelId: string): Promise<AgentSettingsActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAgentMutation('[agent:settings] Failed to update default AI model:', async database => {
    const parsedId = uuidParamSchema.safeParse(modelId)
    if (!parsedId.success) throw new UserFacingError(t.common.operationFailed)
    await setDefaultAgentModel(database, parsedId.data)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, settings, message: t.agentSettings.defaultModelSet }
  })
}

export async function deleteAgentModelAction(modelId: string): Promise<AgentSettingsActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAgentMutation('[agent:settings] Failed to delete AI model:', async database => {
    const parsedId = uuidParamSchema.safeParse(modelId)
    if (!parsedId.success) throw new UserFacingError(t.common.operationFailed)
    await deleteAgentModel(database, parsedId.data)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, settings, message: t.agentSettings.modelRemoved }
  })
}

export async function saveAgentQuotaPolicyAction(
  input: AgentQuotaPolicyInput,
): Promise<AgentSettingsActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAgentMutation('[agent:settings] Failed to update public AI quota policy:', async database => {
    await saveAgentQuotaPolicy(database, input)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, settings, message: t.agentSettings.quotaSaved }
  })
}

export async function saveAgentWritingMemoryAction(
  content: string,
): Promise<AgentSettingsActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAgentMutation('[agent:settings] Failed to update author writing memory:', async database => {
    await saveAgentWritingMemory(database, typeof content === 'string' ? content : '')
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, settings, message: t.agentSettings.writingMemorySaved }
  })
}

export async function blockPublicIpAction(input: {
  ip: string
  reason?: string
}): Promise<AgentSettingsActionResult> {
  return runAgentMutation('[agent:settings] Failed to block IP:', async database => {
    await blockPublicIp(database, input.ip, input.reason ?? '')
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, settings, message: `已将 ${input.ip.trim()} 加入公开 AI 黑名单。` }
  })
}

export async function unblockPublicIpAction(ip: string): Promise<AgentSettingsActionResult> {
  return runAgentMutation('[agent:settings] Failed to unblock IP:', async database => {
    await unblockPublicIp(database, ip)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, settings, message: `已将 ${ip.trim()} 移出公开 AI 黑名单。` }
  })
}

export async function resetTodayPublicUsageAction(options?: {
  reenable?: boolean
}): Promise<AgentSettingsActionResult> {
  return runAgentMutation('[agent:settings] Failed to reset public AI usage:', async database => {
    await resetTodayPublicUsage(database, { reenable: options?.reenable })
    const settings = await getAgentSettingsData(database)
    return {
      status: 'success' as const,
      settings,
      message: options?.reenable
        ? '已重置今日全站计数并重新合闸开启公开 AI 助手。'
        : '已重置今日全站公开 AI 计数。',
    }
  })
}
