'use server'

import { z } from 'zod'
import { getMessages } from '@/lib/i18n'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { revalidateAgentSettingsMutation, revalidateSystemSecurityMutation } from '@/lib/server/revalidate'
import { extractSafeErrorMessage, UserFacingError } from '@/lib/server/user-facing-error'
import { withAdmin } from '@/modules/auth/server/admin'
import { runAdminAction, type AdminActionError } from '@/modules/auth/server/admin-action'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import type { LlmModelConfig, LlmProviderSummary } from '../../model'
import {
  listModelConfigs,
  listProviderSummaries,
  setDefaultLlmModel,
  updateLlmModelAvailability,
} from '../credentials-llm'

const uuidParamSchema = z.string().uuid()

const modelAvailabilitySchema = z
  .object({
    id: z.string().uuid(),
    enabled: z.boolean(),
    publicEnabled: z.boolean(),
  })
  .strict()

function withAdminLlmDatabase<T>(operation: (database: AppDatabase) => Promise<T> | T) {
  return withAdmin(() => withDatabase(operation))
}

function revalidateModelPolicyChanges() {
  revalidateSystemSecurityMutation()
  revalidateAgentSettingsMutation()
}

export type LlmModelPolicyState = {
  providers: LlmProviderSummary[]
  models: LlmModelConfig[]
}

export type UpdateLlmModelAvailabilityResult =
  | {
      status: 'success'
      model: LlmModelConfig
      providers: LlmProviderSummary[]
      models: LlmModelConfig[]
    }
  | AdminActionError

export type SetDefaultLlmModelResult =
  | {
      status: 'success'
      providers: LlmProviderSummary[]
      models: LlmModelConfig[]
      message?: string
    }
  | AdminActionError

async function loadModelPolicyState(database: AppDatabase): Promise<LlmModelPolicyState> {
  const providers = await listProviderSummaries(database)
  const models = await listModelConfigs(database)
  return { providers, models }
}

async function runModelPolicyMutation<Success extends { status: 'success' }>(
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
        revalidateModelPolicyChanges()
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

export async function updateLlmModelAvailabilityAction(input: {
  id: string
  enabled: boolean
  publicEnabled: boolean
}): Promise<UpdateLlmModelAvailabilityResult> {
  const t = getMessages(await getRequestLocale())
  return runModelPolicyMutation('[llm:models] Failed to update AI model availability:', async database => {
    const parsed = modelAvailabilitySchema.safeParse(input)
    if (!parsed.success) throw new UserFacingError(t.common.operationFailed)
    const model = await updateLlmModelAvailability(database, parsed.data)
    const state = await loadModelPolicyState(database)
    return { status: 'success' as const, model, ...state }
  })
}

export async function setDefaultLlmModelAction(modelId: string): Promise<SetDefaultLlmModelResult> {
  const t = getMessages(await getRequestLocale())
  return runModelPolicyMutation('[llm:models] Failed to update default AI model:', async database => {
    const parsedId = uuidParamSchema.safeParse(modelId)
    if (!parsedId.success) throw new UserFacingError(t.common.operationFailed)
    await setDefaultLlmModel(database, parsedId.data)
    const state = await loadModelPolicyState(database)
    return { status: 'success' as const, ...state, message: t.agentSettings.defaultModelSet }
  })
}
