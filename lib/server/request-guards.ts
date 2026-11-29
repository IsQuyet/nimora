import { getSiteUrl } from './site-config'

/** 统一返回禁止缓存的 JSON 错误响应。 */
export function jsonError(message: string, status: number): Response {
  return Response.json(
    { error: message },
    { status, headers: { 'Cache-Control': 'no-store' } },
  )
}

/** 校验写请求 Origin 是否与当前站点同源，防御跨站请求伪造。 */
export function hasAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return false
  try {
    return new URL(origin).origin === getSiteUrl().origin
  } catch {
    return false
  }
}
