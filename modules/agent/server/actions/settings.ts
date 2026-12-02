'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { routes } from '@/lib/routes'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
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
} from '../provider-store'
import {
  blockPublicIp,
  resetTodayPublicUsage,
  saveAgentQuotaPolicy,
  saveAgentWritingMemory,
  unblockPublicIp,
} from '../quota-store'
import { reencryptAllStoredSecrets } from '../reencrypt'

type ActionError = { status: 'error'; message: string; signInRequired?: boolean }

function revalidateAgentPaths() {
  revalidatePath(routes.admin.home)
  revalidatePath(routes.admin.settingsAgent)
  revalidatePath(routes.home, 'layout')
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
        return {
          status: 'error' as const,
          message: error instanceof Error ? error.message : t.common.tryAgain,
        }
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

export async function deleteAgentProviderAction(providerId: string): Promise<AgentSettingsActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAgentMutation('[agent:settings] Failed to delete AI provider:', async database => {
    await deleteAgentProvider(database, providerId)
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
    await importAgentModelsForProvider(database, input.providerId, input.modelIds)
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

export async function setDefaultAgentModelAction(modelId: string): Promise<AgentSettingsActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAgentMutation('[agent:settings] Failed to update default AI model:', async database => {
    await setDefaultAgentModel(database, modelId)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, settings, message: t.agentSettings.defaultModelSet }
  })
}

export async function deleteAgentModelAction(modelId: string): Promise<AgentSettingsActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAgentMutation('[agent:settings] Failed to delete AI model:', async database => {
    await deleteAgentModel(database, modelId)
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

export async function reencryptStoredSecretsAction(): Promise<AgentSettingsActionResult> {
  return runAgentMutation('[agent:settings] Failed to re-encrypt stored secrets:', async database => {
    const result = await reencryptAllStoredSecrets(database)
    const settings = await getAgentSettingsData(database)
    if (result.failed > 0) {
      throw new Error(
        `已重加密 ${result.reencrypted} 条，但有 ${result.failed} 条密文解密失败（请确认 AUTH_SECRET_PREVIOUS 包含对应的历史主密钥）。`,
      )
    }
    return {
      status: 'success' as const,
      settings,
      message:
        result.reencrypted > 0
          ? `已使用当前主密钥完成 ${result.reencrypted} 条加密凭据的重加密（全部升级至 v2 + AAD）。`
          : '全库加密凭据均已使用当前主密钥（v2 + AAD），无需重加密。',
    }
  })
}
