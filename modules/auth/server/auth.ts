import 'server-only'
import { cache } from 'react'
import { betterAuth, type BetterAuthOptions } from 'better-auth'
import { customSession } from 'better-auth/plugins'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { and, eq } from 'drizzle-orm'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { getSiteUrl } from '@/lib/server/site-config'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { getSharedDatabase, withDatabase, type AppDatabase } from '@/lib/server/database'
import { routes } from '@/lib/routes'
import { isDevTerminalAuthEnabled, resolveAdminGithubId } from './dev-auth'
import * as authSchema from './schema'
import { getAuthSecret } from './master-secret'

const SESSION_MAX_AGE = 24 * 60 * 60
let auth: ReturnType<typeof createAuthInstance> | undefined
let authSecret: string | undefined
let pendingAuth: Promise<ReturnType<typeof createAuthInstance> | null> | undefined
let pendingAuthSecret: string | undefined

/** 本地密钥热轮换后清除缓存的 Better Auth 单例，使后续请求立即切换至新主密钥。 */
export function resetAuthInstance() {
  auth = undefined
  authSecret = undefined
  pendingAuth = undefined
  pendingAuthSecret = undefined
}

async function resolveUserFlags(database: AppDatabase, userId: string, adminId: string) {
  const [[adminAccount], [control]] = await Promise.all([
    database
      .select({ id: authSchema.account.id })
      .from(authSchema.account)
      .where(and(
        eq(authSchema.account.userId, userId),
        eq(authSchema.account.providerId, 'github'),
        eq(authSchema.account.accountId, adminId),
      ))
      .limit(1),
    database
      .select({ status: authSchema.userControls.status })
      .from(authSchema.userControls)
      .where(eq(authSchema.userControls.userId, userId))
      .limit(1),
  ])
  return {
    isAdmin: Boolean(adminAccount),
    blocked: !adminAccount && control?.status === 'blocked',
  }
}

function resolveSameHostOrigin(request: Request | undefined, fallbackOrigin: string): string[] {
  const origins = [fallbackOrigin]
  if (!request) return origins
  const host = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
    || request.headers.get('host')?.trim()
  if (!host) return origins
  const protoHeader = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
  let proto = protoHeader === 'https' || protoHeader === 'http' ? protoHeader : null
  if (!proto) {
    try {
      proto = new URL(request.url).protocol.replace(':', '')
    } catch {
      proto = 'http'
    }
  }
  const sameHostOrigin = `${proto}://${host}`
  if (!origins.includes(sameHostOrigin)) {
    origins.push(sameHostOrigin)
  }
  return origins
}

export function isGitHubOAuthConfigured(): boolean {
  if (!isDatabaseConfigured()) return false
  const clientId = process.env.GITHUB_CLIENT_ID?.trim()
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim()
  const adminId = process.env.ADMIN_GITHUB_ID?.trim()
  if (!clientId || !clientSecret || !adminId) return false
  return Boolean(getAuthSecret())
}

function buildBetterAuthOptions(): BetterAuthOptions | null {
  if (!isDatabaseConfigured()) return null
  const devEnabled = isDevTerminalAuthEnabled()
  const clientId = process.env.GITHUB_CLIENT_ID?.trim()
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim()
  const adminId = resolveAdminGithubId()
  const hasGitHub = Boolean(clientId && clientSecret)
  if (!devEnabled && (!hasGitHub || !adminId)) return null

  const secret = getAuthSecret()
  if (!secret) return null

  const baseOrigin = getSiteUrl().origin

  return {
    baseURL: baseOrigin,
    secret,
    advanced: { disableOriginCheck: false },
    ...(devEnabled
      ? { trustedOrigins: (request?: Request) => resolveSameHostOrigin(request, baseOrigin) }
      : {}),
    session: { expiresIn: SESSION_MAX_AGE, disableSessionRefresh: true },
    ...(hasGitHub ? { socialProviders: { github: { clientId: clientId!, clientSecret: clientSecret! } } } : {}),
    user: {
      validateUserInfo({ source }) {
        // 仅允许通过 GitHub OAuth 登录；普通 GitHub 账号可作为普通成员建号，后台权限仍严格由 ADMIN_GITHUB_ID 判定。
        if (source.method !== 'oauth' || source.oauth?.providerId !== 'github') {
          return { error: 'account_not_allowed' }
        }
      },
    },
    account: {
      accountLinking: { enabled: false },
      encryptOAuthTokens: true,
    },
    onAPIError: { errorURL: routes.login },
    disabledPaths: ['/get-access-token', '/refresh-token', '/sign-out'],
  }
}

function createAuthInstance(database: AppDatabase, options: BetterAuthOptions) {
  return betterAuth({
    ...options,
    database: drizzleAdapter(database, { provider: 'pg', schema: authSchema, transaction: true }),
    plugins: [
      customSession(async ({ user, session }) => {
        const adminId = resolveAdminGithubId()
        if (!adminId) return { user, session, isAdmin: false, blocked: false, flagsResolved: true }
        try {
          const flags = await withDatabase(db => resolveUserFlags(db, user.id, adminId))
          return { user, session, ...flags, flagsResolved: true }
        } catch {
          return { user, session, isAdmin: false, blocked: false, flagsResolved: false }
        }
      }),
    ],
  })
}

export function getAuthOptions(): BetterAuthOptions | null {
  return buildBetterAuthOptions()
}

export async function getAuth() {
  const options = buildBetterAuthOptions()
  if (!options) {
    resetAuthInstance()
    return null
  }
  const nextSecret = typeof options.secret === 'string' ? options.secret : undefined
  if (auth && authSecret === nextSecret) return auth

  if (auth && authSecret !== nextSecret) {
    auth = undefined
    authSecret = undefined
  }
  if (!pendingAuth || pendingAuthSecret !== nextSecret) {
    pendingAuthSecret = nextSecret
    pendingAuth = getSharedDatabase()
      .then(database => {
        const instance = createAuthInstance(database, options)
        auth = instance
        authSecret = nextSecret
        return instance
      })
      .finally(() => {
        if (pendingAuthSecret === nextSecret) {
          pendingAuth = undefined
          pendingAuthSecret = undefined
        }
      })
  }
  return pendingAuth
}

/** 读取当前已登录用户的完整会话与角色标记（管理员 / 普通成员 / 封禁状态）。 */
export const getAuthSession = cache(async () => {
  await connection()
  const authInstance = await getAuth()
  if (!authInstance) return null

  const requestHeaders = await headers()
  const baseSession = await authInstance.api.getSession({ headers: requestHeaders })
  if (!baseSession) return null

  const adminId = resolveAdminGithubId()
  if (!adminId) return null

  const withFlags = baseSession as typeof baseSession & {
    isAdmin?: boolean
    blocked?: boolean
    flagsResolved?: boolean
  }
  if (withFlags.flagsResolved) {
    return {
      session: baseSession.session,
      user: baseSession.user,
      isAdmin: Boolean(withFlags.isAdmin),
      blocked: Boolean(withFlags.blocked),
    }
  }

  const flags = await withDatabase(database => resolveUserFlags(database, baseSession.user.id, adminId))
  return {
    session: baseSession.session,
    user: baseSession.user,
    ...flags,
  }
})

export const getAdminSession = cache(async () => {
  const viewer = await getAuthSession()
  if (!viewer || !viewer.isAdmin) return null
  return { session: viewer.session, user: viewer.user }
})

export async function requireAdminSession() {
  const viewer = await getAuthSession()
  if (!viewer) redirect(routes.login)
  if (!viewer.isAdmin) redirect(`${routes.login}?error=account_not_allowed`)
  return { session: viewer.session, user: viewer.user }
}
