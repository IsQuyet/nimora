'use server'

import { revalidatePath } from 'next/cache'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { routes } from '@/lib/routes'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { runAdminAction } from '@/modules/auth/server/admin-action'
import { withAdmin } from '@/modules/auth/server/admin'
import type {
  AgentModelConfig,
  AgentModelInput,
  AgentProtocol,
  AgentProviderInput,
  AgentProviderPublic,
  AgentQuotaPolicyInput,
  AgentSettingsData,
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
import { saveAgentQuotaPolicy } from '../quota-store'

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
  return runAgentMutation('保存 AI 供应商失败。', async database => {
    const provider = await saveAgentProvider(database, input)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, provider, settings }
  })
}

export async function deleteAgentProviderAction(providerId: string): Promise<AgentSettingsActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAgentMutation('删除 AI 供应商失败。', async database => {
    await deleteAgentProvider(database, providerId)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, settings, message: t.agentSettings.providerDeleted }
  })
}

export async function testAgentProviderAction(input: {
  providerId?: string
  protocol: AgentProtocol
  baseUrl?: string
  apiKey?: string
}): Promise<UpstreamModelDiscovery & { signInRequired?: boolean }> {
  const t = getMessages(await getRequestLocale())
  const result = await withAdminAgentDatabase(database => probeAgentProviderModels(database, input))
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
  return runAgentMutation('导入 AI 模型失败。', async database => {
    await importAgentModelsForProvider(database, input.providerId, input.modelIds)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, settings, message: t.agentSettings.modelsImported }
  })
}

export async function saveAgentModelAction(input: AgentModelInput): Promise<SaveAgentModelResult> {
  return runAgentMutation('保存 AI 模型配置失败。', async database => {
    const model = await saveAgentModel(database, input)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, model, settings }
  })
}

export async function setDefaultAgentModelAction(modelId: string): Promise<AgentSettingsActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAgentMutation('更新默认模型失败。', async database => {
    await setDefaultAgentModel(database, modelId)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, settings, message: t.agentSettings.defaultModelSet }
  })
}

export async function deleteAgentModelAction(modelId: string): Promise<AgentSettingsActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAgentMutation('删除 AI 模型失败。', async database => {
    await deleteAgentModel(database, modelId)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, settings, message: t.agentSettings.modelRemoved }
  })
}

export async function saveAgentQuotaPolicyAction(
  input: AgentQuotaPolicyInput,
): Promise<AgentSettingsActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAgentMutation('更新访客 AI 配额策略失败。', async database => {
    await saveAgentQuotaPolicy(database, input)
    const settings = await getAgentSettingsData(database)
    return { status: 'success' as const, settings, message: t.agentSettings.quotaSaved }
  })
}
