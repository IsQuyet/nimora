import { handleCreateConversation, handleListConversations } from '@/modules/agent/server/conversation-routes'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  return handleListConversations(request, 'admin')
}

export async function POST(request: Request) {
  return handleCreateConversation(request, 'admin')
}
