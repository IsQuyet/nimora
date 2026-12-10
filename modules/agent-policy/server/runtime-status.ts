import 'server-only'
import { cache } from 'react'
import { connection } from 'next/server'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import type { LlmModelOption } from '@/modules/llm/model'
import { listEnabledModelOptions } from '@/modules/llm/server/runtime'
import { getAgentPublicPolicy } from './store'

export type PublicAgentRuntimeStatus = {
  databaseConfigured: boolean
  publicChatEnabled: boolean
  publicConfigured: boolean
  publicModel: string
  publicModels: LlmModelOption[]
}

/** 轻量级全站公共抽屉状态查询：不加载 AI SDK / 工具链，并在关闭公开聊天时跳过模型表查询。 */
export const getPublicAgentRuntimeStatus = cache(async (): Promise<PublicAgentRuntimeStatus> => {
  await connection()
  const databaseConfigured = isDatabaseConfigured()
  if (!databaseConfigured) {
    return {
      databaseConfigured: false,
      publicChatEnabled: false,
      publicConfigured: false,
      publicModel: '',
      publicModels: [],
    }
  }

  try {
    const database = await getSharedDatabase()
    const policy = await getAgentPublicPolicy(database)
    if (!policy.publicChatEnabled) {
      return {
        databaseConfigured: true,
        publicChatEnabled: false,
        publicConfigured: false,
        publicModel: '',
        publicModels: [],
      }
    }

    const publicModels = await listEnabledModelOptions(database, { publicOnly: true })
    const defaultPublicOption = publicModels.find(item => item.isDefault) ?? publicModels[0] ?? null
    return {
      databaseConfigured: true,
      publicChatEnabled: true,
      publicConfigured: publicModels.length > 0,
      publicModel: defaultPublicOption?.modelId ?? '',
      publicModels,
    }
  } catch {
    return {
      databaseConfigured: true,
      publicChatEnabled: false,
      publicConfigured: false,
      publicModel: '',
      publicModels: [],
    }
  }
})
