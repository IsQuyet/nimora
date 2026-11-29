import 'server-only'
import { getAuthSession } from './auth'

export type AuthUserSession = NonNullable<Awaited<ReturnType<typeof getAuthSession>>>

export type AuthUserResult<T> =
  | { authorized: false; reason: 'unauthenticated' | 'blocked' }
  | { authorized: true; session: AuthUserSession; value: T }

/** 只在当前请求存在未封禁的已登录用户（含普通成员与管理员）时执行操作。 */
export async function withAuthUser<T>(
  operation: (session: AuthUserSession) => T,
): Promise<AuthUserResult<Awaited<T>>> {
  const session = await getAuthSession()
  if (!session) return { authorized: false, reason: 'unauthenticated' }
  if (session.blocked) return { authorized: false, reason: 'blocked' }
  return { authorized: true, session, value: await operation(session) }
}
