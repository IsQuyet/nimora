import { NextResponse, type NextRequest } from 'next/server'

const SESSION_COOKIE_NAMES = [
  'better-auth.session_token',
  '__Secure-better-auth.session_token',
] as const

function hasSessionCookie(request: NextRequest): boolean {
  for (const name of SESSION_COOKIE_NAMES) {
    const value = request.cookies.get(name)?.value?.trim()
    if (value) return true
  }
  return false
}

/**
 * Next.js 16 Proxy 默认拒绝外层防线：
 * 对所有 `/api/admin/*` 与后台导出路由执行无会话 Cookie 即刻 401 拦截；
 * 具体的会话验签、有效期与 `ADMIN_GITHUB_ID` 数据库角色核验继续由各 Route Handler 内 `withAdmin` / `getAdminSession` 纵深兜底。
 */
export function proxy(request: NextRequest) {
  if (!hasSessionCookie(request)) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
  }
  return NextResponse.next()
}

export const config = {
  matcher: ['/api/admin/:path*', '/admin/posts/:id/export'],
}
