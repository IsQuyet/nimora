'use server'

import { z } from 'zod'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { revalidateAgentSettingsMutation } from '@/lib/server/revalidate'
import { extractSafeErrorMessage, UserFacingError } from '@/lib/server/user-facing-error'
import { runAdminAction } from '@/modules/auth/server/admin-action'
import { withAdmin } from '@/modules/auth/server/admin'
import {
  type AgentModelConfig,
  type AgentQuotaPolicyInput,
  type AgentSettingsData,
} from '../../model'
import {
  getAgentSettingsData,
  setDefaultAgentModel,
  updateAgentModelAvailability,
} from '../provider-store'
import {
  resetTodayPublicUsage,
  saveAgentQuotaPolicy,
  saveAgentWritingMemory,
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
      unauthorizedMessage: t.common.adminRequired,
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

const uuidParamSchema = z.string().uuid()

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
