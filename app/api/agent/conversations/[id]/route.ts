import { handleDeleteConversation, handleGetConversation } from '@/modules/agent/server/conversation-routes'

export const runtime = 'nodejs'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params
  return handleGetConversation(id, 'public')
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const { id } = await params
  return handleDeleteConversation(request, id, 'public')
}
