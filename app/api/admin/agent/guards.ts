import { getSiteUrl } from '@/lib/server/site-config'

export function jsonAgentError(message: string, status: number) {
  return Response.json(
    { error: message },
    { status, headers: { 'Cache-Control': 'no-store' } },
  )
}

export function hasAllowedAgentOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return false
  try {
    return new URL(origin).origin === getSiteUrl().origin
  } catch {
    return false
  }
}
