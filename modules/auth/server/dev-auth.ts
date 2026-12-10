import 'server-only'
import { randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { makeSignature } from 'better-auth/crypto'
import { getCookies } from 'better-auth/cookies'
import { eq } from 'drizzle-orm'
import { withDatabase } from '@/lib/server/database'
import { getSiteUrl } from '@/lib/server/site-config'
import * as authSchema from './schema'
import { getAuthSecret, initializeAuthSecret } from './master-secret'

export const DEV_LOCAL_ADMIN_ID = 'dev-local-admin'
const DEV_ADMIN_USER_ID = 'dev-local-admin'
const DEV_ADMIN_ACCOUNT_ID = 'dev-local-admin-github'
const DEV_MEMBER_USER_ID = 'dev-local-member'

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const CODE_LENGTH = 8
const CHALLENGE_TTL_MS = 5 * 60 * 1000
const MAX_FAILED_ATTEMPTS = 5
const DEV_SESSION_MAX_AGE_SECONDS = 24 * 60 * 60

export type DevLoginRole = 'admin' | 'member'

type DevChallenge = {
  code: string
  expiresAt: number
  attempts: number
}

type DevAuthGlobalState = {
  challenge: DevChallenge | null
}

const DEV_AUTH_STATE_KEY = Symbol.for('nimora.devTerminalAuthState')

function getState(): DevAuthGlobalState {
  const holder = globalThis as Record<symbol, DevAuthGlobalState | undefined>
  if (!holder[DEV_AUTH_STATE_KEY]) {
    holder[DEV_AUTH_STATE_KEY] = { challenge: null }
  }
  return holder[DEV_AUTH_STATE_KEY]
}

/**
 * 仅在 Next.js 本地开发态（`NODE_ENV === 'development'`）启用终端一次性口令登录。
 * 生产构建/运行（`NODE_ENV === 'production'`）及测试态（`'test'`）下恒为 false。
 */
export function isDevTerminalAuthEnabled(): boolean {
  return process.env.NODE_ENV === 'development'
}

/** 解析当前管理员 GitHub Account ID；开发态未配 GitHub OAuth 时回退到本地占位 ID。 */
export function resolveAdminGithubId(): string | null {
  const configured = process.env.ADMIN_GITHUB_ID?.trim()
  if (configured) return configured
  return isDevTerminalAuthEnabled() ? DEV_LOCAL_ADMIN_ID : null
}

function generateCode(): string {
  let out = ''
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    out += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)]
  }
  return out
}

function formatCodeForDisplay(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`
}

function normalizeCodeInput(raw: string): string {
  return raw.replace(/[\s-]+/g, '').toUpperCase()
}

function printChallengeToTerminal(challenge: DevChallenge): void {
  const formatted = formatCodeForDisplay(challenge.code)
  const ttlMinutes = Math.round(CHALLENGE_TTL_MS / 60_000)
  // 仅打印到启动 dev server 的服务端终端 stdout，绝不通过 HTTP 返回给客户端
  console.info(
    [
      '',
      '┌──────────────────────────────────────────────────────┐',
      `│  Nimora Dev Terminal Login (valid ${ttlMinutes}m, single-use)    │`,
      '│                                                      │',
      `│                  ${formatted}                           │`,
      '│                                                      │',
      '│  Enter this code at /login (localhost or LAN)        │',
      '└──────────────────────────────────────────────────────┘',
      '',
    ].join('\n'),
  )
}

/**
 * 在服务端内存中确保存在一个未过期的一次性终端口令并打印到终端。
 * - `forceRefresh: false`（默认）：若已有未过期口令则复用（防止重复刷新页面刷屏），并重新打印一次提示；
 * - `forceRefresh: true`：强制轮换为全新随机口令并打印。
 */
export function ensureDevLoginChallenge(options: { forceRefresh?: boolean; silent?: boolean } = {}): {
  expiresAt: number
  expiresInSeconds: number
} | null {
  if (!isDevTerminalAuthEnabled()) return null
  const state = getState()
  const now = Date.now()

  if (
    options.forceRefresh ||
    !state.challenge ||
    state.challenge.expiresAt <= now ||
    state.challenge.attempts >= MAX_FAILED_ATTEMPTS
  ) {
    state.challenge = {
      code: generateCode(),
      expiresAt: now + CHALLENGE_TTL_MS,
      attempts: 0,
    }
  }

  if (!options.silent) {
    printChallengeToTerminal(state.challenge)
  }

  return {
    expiresAt: state.challenge.expiresAt,
    expiresInSeconds: Math.max(1, Math.ceil((state.challenge.expiresAt - now) / 1000)),
  }
}

export type VerifyDevCodeResult =
  | { ok: true }
  | { ok: false; reason: 'disabled' | 'expired' | 'locked' | 'invalid' }

/** 常量时间核验一次性终端口令；校验成功立即销毁，连续输错超限立即作废。 */
export function verifyDevLoginCode(input: string): VerifyDevCodeResult {
  if (!isDevTerminalAuthEnabled()) return { ok: false, reason: 'disabled' }
  const state = getState()
  const challenge = state.challenge
  const now = Date.now()

  if (!challenge || challenge.expiresAt <= now) {
    state.challenge = null
    return { ok: false, reason: 'expired' }
  }

  const normalized = normalizeCodeInput(input)
  const expectedBuffer = Buffer.from(challenge.code, 'utf8')
  const actualBuffer = Buffer.from(normalized, 'utf8')
  const matched =
    actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer)

  if (!matched) {
    challenge.attempts += 1
    if (challenge.attempts >= MAX_FAILED_ATTEMPTS) {
      state.challenge = null
      return { ok: false, reason: 'locked' }
    }
    return { ok: false, reason: 'invalid' }
  }

  // 一次性口令校验通过即销毁
  state.challenge = null
  return { ok: true }
}

/** 仅供测试清理内存挑战态使用。 */
export function resetDevLoginChallengeForTest(): void {
  getState().challenge = null
}

/** 仅供测试读取当前内存口令使用（生产态恒返回 null）。 */
export function peekDevLoginCodeForTest(): string | null {
  if (!isDevTerminalAuthEnabled()) return null
  return getState().challenge?.code ?? null
}

function isHttpsRequest(request: Request): boolean {
  const forwarded = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
  if (forwarded) return forwarded === 'https'
  try {
    return new URL(request.url).protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * 为本地开发角色签发真实的 Better Auth 会话记录与 HMAC-SHA256 签名 Cookie。
 * 下游 `proxy.ts`、`getAuthSession()`、`getAdminSession()` 均按真实会话路径校验，不设任何绕过分支。
 */
export async function mintDevSessionCookie(
  role: DevLoginRole,
  request: Request,
): Promise<{ setCookie: string; userId: string }> {
  if (!isDevTerminalAuthEnabled()) {
    throw new Error('Dev terminal auth is only available in development mode.')
  }

  let secret = getAuthSecret()
  if (!secret) {
    initializeAuthSecret()
    secret = getAuthSecret()
  }
  if (!secret) {
    throw new Error('AUTH_SECRET is unavailable.')
  }

  const adminGithubId = resolveAdminGithubId() ?? DEV_LOCAL_ADMIN_ID
  const now = new Date()
  const expiresAt = new Date(now.getTime() + DEV_SESSION_MAX_AGE_SECONDS * 1000)
  const token = randomBytes(24).toString('base64url')
  const sessionId = randomUUID()
  const userId = role === 'admin' ? DEV_ADMIN_USER_ID : DEV_MEMBER_USER_ID
  const name = role === 'admin' ? 'Local Dev Admin' : 'Local Dev Member'
  const email = role === 'admin' ? 'dev-admin@localhost.invalid' : 'dev-member@localhost.invalid'
  const ipAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null
  const userAgent = request.headers.get('user-agent') || null

  await withDatabase(async db => {
    await db
      .insert(authSchema.user)
      .values({
        id: userId,
        name,
        email,
        emailVerified: true,
        image: null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: authSchema.user.id,
        set: { name, updatedAt: now },
      })

    if (role === 'admin') {
      const [existingAccount] = await db
        .select({ id: authSchema.account.id })
        .from(authSchema.account)
        .where(eq(authSchema.account.id, DEV_ADMIN_ACCOUNT_ID))
        .limit(1)

      if (existingAccount) {
        await db
          .update(authSchema.account)
          .set({ accountId: adminGithubId, providerId: 'github', userId, updatedAt: now })
          .where(eq(authSchema.account.id, DEV_ADMIN_ACCOUNT_ID))
      } else {
        await db.insert(authSchema.account).values({
          id: DEV_ADMIN_ACCOUNT_ID,
          accountId: adminGithubId,
          providerId: 'github',
          userId,
          createdAt: now,
          updatedAt: now,
        })
      }
    }

    await db.insert(authSchema.session).values({
      id: sessionId,
      token,
      userId,
      expiresAt,
      createdAt: now,
      updatedAt: now,
      ipAddress,
      userAgent,
    })
  })

  const baseURL = getSiteUrl().origin
  const sessionCookieDef = getCookies({ baseURL, secret }).sessionToken
  const signature = await makeSignature(token, secret)
  const encodedValue = encodeURIComponent(`${token}.${signature}`)
  const useSecure =
    sessionCookieDef.name.startsWith('__Secure-') || isHttpsRequest(request)

  const parts = [
    `${sessionCookieDef.name}=${encodedValue}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${DEV_SESSION_MAX_AGE_SECONDS}`,
  ]
  if (useSecure) parts.push('Secure')

  return { setCookie: parts.join('; '), userId }
}
