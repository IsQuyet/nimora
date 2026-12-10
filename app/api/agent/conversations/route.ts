import { handleCreateConversation, handleListConversations } from '@/modules/agent/server/conversation-routes'
import { listEnabledModelOptions } from '@/modules/llm/server/runtime'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  return handleListConversations(request, 'public')
}

export async function POST(request: Request) {
  return handleCreateConversation(request, 'public', {
    resolveDefaultModel: async database => {
      const enabledModels = await listEnabledModelOptions(database, { publicOnly: true })
      return enabledModels.find(item => item.isDefault)?.modelId ?? enabledModels[0]?.modelId ?? null
    },
  })
}
