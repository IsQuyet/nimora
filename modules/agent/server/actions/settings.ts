'use server'

import { revalidatePath } from 'next/cache'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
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

export type AgentSettingsActionResult =
  | { status: 'success'; settings: AgentSettingsData; message?: string }
  | ActionError

export type SaveAgentProviderResult =
  | { status: 'success'; provider: AgentProviderPublic; settings: AgentSettingsData }
  | ActionError

export type SaveAgentModelResult =
  | { status: 'success'; model: AgentModelConfig; settings: AgentSettingsData }
  | ActionError

export async function saveAgentProviderAction(
  input: AgentProviderInput,
): Promise<SaveAgentProviderResult> {
  const result = await withAdmin(async () => {
    try {
      const payload = await withDatabase(async database => {
        const provider = await saveAgentProvider(database, input)
        const settings = await getAgentSettingsData(database)
        return { provider, settings }
      })
      revalidateAgentPaths()
      return { status: 'success' as const, ...payload }
    } catch (error) {
      return {
        status: 'error' as const,
        message: error instanceof Error ? error.message : '保存供应商配置失败。',
      }
    }
  })

  if (!result.authorized) {
    return { status: 'error', message: '请先以管理员身份登录。', signInRequired: true }
  }
  return result.value
}

export async function deleteAgentProviderAction(providerId: string): Promise<AgentSettingsActionResult> {
  const result = await withAdmin(async () =>
    withDatabase(async database => {
      await deleteAgentProvider(database, providerId)
      const settings = await getAgentSettingsData(database)
      return { status: 'success' as const, settings, message: '已删除供应商及其关联模型。' }
    }),
  )
  if (!result.authorized) {
    return { status: 'error', message: '请先以管理员身份登录。', signInRequired: true }
  }
  revalidateAgentPaths()
  return result.value
}

export async function testAgentProviderAction(input: {
  providerId?: string
  protocol: AgentProtocol
  baseUrl?: string
  apiKey?: string
}): Promise<UpstreamModelDiscovery & { signInRequired?: boolean }> {
  const result = await withAdmin(() =>
    withDatabase(database => probeAgentProviderModels(database, input)),
  )
  if (!result.authorized) {
    return { ok: false, models: [], message: '请先以管理员身份登录。', signInRequired: true }
  }
  return result.value
}

export async function importAgentModelsAction(input: {
  providerId: string
  modelIds: string[]
}): Promise<AgentSettingsActionResult> {
  const result = await withAdmin(async () => {
    try {
      const settings = await withDatabase(async database => {
        await importAgentModelsForProvider(database, input.providerId, input.modelIds)
        return getAgentSettingsData(database)
      })
      revalidateAgentPaths()
      return { status: 'success' as const, settings, message: '已导入所选模型。' }
    } catch (error) {
      return {
        status: 'error' as const,
        message: error instanceof Error ? error.message : '导入模型失败。',
      }
    }
  })
  if (!result.authorized) {
    return { status: 'error', message: '请先以管理员身份登录。', signInRequired: true }
  }
  return result.value
}

export async function saveAgentModelAction(input: AgentModelInput): Promise<SaveAgentModelResult> {
  const result = await withAdmin(async () => {
    try {
      const payload = await withDatabase(async database => {
        const model = await saveAgentModel(database, input)
        const settings = await getAgentSettingsData(database)
        return { model, settings }
      })
      revalidateAgentPaths()
      return { status: 'success' as const, ...payload }
    } catch (error) {
      return {
        status: 'error' as const,
        message: error instanceof Error ? error.message : '保存模型配置失败。',
      }
    }
  })
  if (!result.authorized) {
    return { status: 'error', message: '请先以管理员身份登录。', signInRequired: true }
  }
  return result.value
}

export async function setDefaultAgentModelAction(modelId: string): Promise<AgentSettingsActionResult> {
  const result = await withAdmin(async () =>
    withDatabase(async database => {
      await setDefaultAgentModel(database, modelId)
      const settings = await getAgentSettingsData(database)
      return { status: 'success' as const, settings, message: '已设为默认模型。' }
    }),
  )
  if (!result.authorized) {
    return { status: 'error', message: '请先以管理员身份登录。', signInRequired: true }
  }
  revalidateAgentPaths()
  return result.value
}

export async function deleteAgentModelAction(modelId: string): Promise<AgentSettingsActionResult> {
  const result = await withAdmin(async () =>
    withDatabase(async database => {
      await deleteAgentModel(database, modelId)
      const settings = await getAgentSettingsData(database)
      return { status: 'success' as const, settings, message: '已移除模型配置。' }
    }),
  )
  if (!result.authorized) {
    return { status: 'error', message: '请先以管理员身份登录。', signInRequired: true }
  }
  revalidateAgentPaths()
  return result.value
}

export async function saveAgentQuotaPolicyAction(
  input: AgentQuotaPolicyInput,
): Promise<AgentSettingsActionResult> {
  const result = await withAdmin(async () => {
    try {
      const settings = await withDatabase(async database => {
        await saveAgentQuotaPolicy(database, input)
        return getAgentSettingsData(database)
      })
      revalidateAgentPaths()
      return { status: 'success' as const, settings, message: '已更新访客 AI 配额策略。' }
    } catch (error) {
      return {
        status: 'error' as const,
        message: error instanceof Error ? error.message : '保存访客配额策略失败。',
      }
    }
  })
  if (!result.authorized) {
    return { status: 'error', message: '请先以管理员身份登录。', signInRequired: true }
  }
  return result.value
}
