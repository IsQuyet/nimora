'use server'

import { getMessages } from '@/lib/i18n'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { revalidateAgentSettingsMutation } from '@/lib/server/revalidate'
import { extractSafeErrorMessage } from '@/lib/server/user-facing-error'
import { withAdmin } from '@/modules/auth/server/admin'
import { runAdminAction, type AdminActionError } from '@/modules/auth/server/admin-action'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import type { AgentPolicySettingsData, AgentPublicPolicyInput } from '../../model'
import {
  getAgentPolicySettingsData,
  resetTodayPublicUsage,
  saveAgentPublicPolicy,
  saveAgentWritingMemory,
} from '../store'

function withAdminPolicyDatabase<T>(operation: (database: AppDatabase) => Promise<T> | T) {
  return withAdmin(() => withDatabase(operation))
}

export type AgentPolicyActionResult =
  | { status: 'success'; data: AgentPolicySettingsData; message?: string }
  | AdminActionError

async function runPolicyMutation(
  errorLog: string,
  operation: (database: AppDatabase) => Promise<{ message?: string }>,
): Promise<AgentPolicyActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAdminAction(
    withAdminPolicyDatabase,
    {
      unauthorizedMessage: t.common.adminRequired,
      errorLog,
      errorMessage: t.common.tryAgain,
    },
    async database => {
      try {
        const outcome = await operation(database)
        const data = await getAgentPolicySettingsData(database)
        revalidateAgentSettingsMutation()
        return { status: 'success' as const, data, message: outcome.message }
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

export async function saveAgentPublicPolicyAction(
  input: AgentPublicPolicyInput,
): Promise<AgentPolicyActionResult> {
  const t = getMessages(await getRequestLocale())
  return runPolicyMutation('[agent-policy] Failed to update public AI policy:', async database => {
    await saveAgentPublicPolicy(database, input)
    return { message: t.agentSettings.quotaSaved }
  })
}

export async function saveAgentWritingMemoryAction(
  content: string,
): Promise<AgentPolicyActionResult> {
  const t = getMessages(await getRequestLocale())
  return runPolicyMutation('[agent-policy] Failed to update author writing memory:', async database => {
    await saveAgentWritingMemory(database, typeof content === 'string' ? content : '')
    return { message: t.agentSettings.writingMemorySaved }
  })
}

export async function resetTodayPublicUsageAction(options?: {
  reenable?: boolean
}): Promise<AgentPolicyActionResult> {
  return runPolicyMutation('[agent-policy] Failed to reset public AI usage:', async database => {
    await resetTodayPublicUsage(database, { reenable: options?.reenable })
    return {
      message: options?.reenable
        ? '已重置今日全站计数并重新合闸开启公开 AI 助手。'
        : '已重置今日全站公开 AI 计数。',
    }
  })
}
