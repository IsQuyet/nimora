import { handleCreateConversation, handleListConversations } from '@/modules/agent/server/conversation-routes'
import { listEnabledModelOptions } from '@/modules/llm/server/runtime'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  return handleListConversations(request, 'admin')
}

export async function POST(request: Request) {
  return handleCreateConversation(request, 'admin', {
    resolveDefaultModel: async database => {
      const enabledModels = await listEnabledModelOptions(database)
      return enabledModels.find(item => item.isDefault)?.modelId ?? enabledModels[0]?.modelId ?? null
    },
  })
}
