// @vitest-environment node
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDatabaseConnections, initializeDatabase } from '@/lib/server/database'
import { proxy } from '@/proxy'
import { initializeAuthSecret } from './master-secret'

async function freePort() {
  const listener = createServer()
  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const address = listener.address()
  assert.ok(address && typeof address !== 'string')
  await new Promise<void>((resolve, reject) => listener.close(error => (error ? reject(error) : resolve())))
  return address.port
}

const nextMocks = vi.hoisted(() => ({ requestHeaders: new Headers() }))
vi.mock('server-only', () => ({}))
vi.mock('next/server', async importOriginal => ({
  ...(await importOriginal<typeof import('next/server')>()),
  connection: async () => {},
}))
vi.mock('next/headers', () => ({ headers: async () => nextMocks.requestHeaders }))

let directory: string
let pglite: PGlite
let pgServer: PGLiteSocketServer
let databaseUrl: string

beforeEach(async () => {
  vi.resetModules()
  vi.unstubAllEnvs()
  nextMocks.requestHeaders = new Headers()
  directory = mkdtempSync(join(tmpdir(), 'nim-dev-auth-test-'))
  pglite = new PGlite(join(directory, 'pgdata'))
  await pglite.waitReady
  const port = await freePort()
  pgServer = new PGLiteSocketServer({ db: pglite, host: '127.0.0.1', port })
  await pgServer.start()
  databaseUrl = `postgresql://postgres@127.0.0.1:${port}/postgres`

  vi.stubEnv('DATA_DIR', directory)
  vi.stubEnv('DATABASE_URL', databaseUrl)
  vi.stubEnv('DATABASE_POOL_MAX', '1')
  vi.stubEnv('SITE_URL', 'http://localhost:3000')
  vi.stubEnv('GITHUB_CLIENT_ID', '')
  vi.stubEnv('GITHUB_CLIENT_SECRET', '')
  vi.stubEnv('ADMIN_GITHUB_ID', '')
  vi.stubEnv('AUTH_SECRET', '')

  await initializeDatabase(databaseUrl)
  initializeAuthSecret()
}, 30_000)

afterEach(async () => {
  const devAuth = await import('./dev-auth')
  devAuth.resetDevLoginChallengeForTest()
  await closeDatabaseConnections()
  await pgServer.stop()
  await pglite.close()
  rmSync(directory, { recursive: true, force: true })
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('开发态终端一次性口令登录（Proof of Terminal）', () => {
  it('在 production 与 test 环境下完全禁用，路由硬返回 404', async () => {
    for (const env of ['production', 'test'] as const) {
      vi.stubEnv('NODE_ENV', env)
      const devAuth = await import('./dev-auth')
      const devRoute = await import('@/app/api/auth/dev-login/route')

      expect(devAuth.isDevTerminalAuthEnabled()).toBe(false)
      expect(devAuth.ensureDevLoginChallenge({ silent: true })).toBeNull()
      expect(devAuth.verifyDevLoginCode('ABCD1234')).toEqual({ ok: false, reason: 'disabled' })

      const getRes = devRoute.GET()
      expect(getRes.status).toBe(404)

      const postIssue = await devRoute.POST(
        new Request('http://localhost:3000/api/auth/dev-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', host: 'localhost:3000', origin: 'http://localhost:3000' },
          body: JSON.stringify({ action: 'issue' }),
        }),
      )
      expect(postIssue.status).toBe(404)
    }
  })

  it('仅打印到终端不回传 HTTP 明文，校验防跨源、单次消费且连续输错 5 次锁定作废', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
    const devAuth = await import('./dev-auth')
    const devRoute = await import('@/app/api/auth/dev-login/route')

    // 跨源 CSRF 拒绝
    const csrfRes = await devRoute.POST(
      new Request('http://192.168.1.50:3000/api/auth/dev-login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: '192.168.1.50:3000',
          origin: 'https://evil.example',
        },
        body: JSON.stringify({ action: 'issue' }),
      }),
    )
    expect(csrfRes.status).toBe(403)

    // 正常签发口令：HTTP 响应绝不包含口令明文，只打印在服务端终端
    const issueRes = await devRoute.POST(
      new Request('http://192.168.1.50:3000/api/auth/dev-login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: '192.168.1.50:3000',
          origin: 'http://192.168.1.50:3000',
        },
        body: JSON.stringify({ action: 'issue' }),
      }),
    )
    expect(issueRes.status).toBe(200)
    const issuedText = await issueRes.text()
    const code = devAuth.peekDevLoginCodeForTest()
    assert.ok(code && code.length === 8)
    expect(issuedText).not.toContain(code)
    expect(infoSpy).toHaveBeenCalled()
    expect(String(infoSpy.mock.calls.at(-1)?.[0])).toContain(`${code.slice(0, 4)}-${code.slice(4)}`)

    // 连续 5 次输错锁定作废
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const bad = await devRoute.POST(
        new Request('http://192.168.1.50:3000/api/auth/dev-login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            host: '192.168.1.50:3000',
            origin: 'http://192.168.1.50:3000',
          },
          body: JSON.stringify({ code: 'WRONG999', role: 'admin' }),
        }),
      )
      expect(bad.status).toBe(401)
      const body = (await bad.json()) as { status: string }
      expect(body.status).toBe(attempt < 5 ? 'invalid' : 'locked')
    }
    expect(devAuth.peekDevLoginCodeForTest()).toBeNull()
  })

  it('零 GitHub OAuth 配置下支持局域网手机验证口令签发真实管理员与普通成员会话，并通过 proxy、getAdminSession 与同源登出全链路', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.spyOn(console, 'info').mockImplementation(() => {})
    const devAuth = await import('./dev-auth')
    const authMod = await import('./auth')
    const devRoute = await import('@/app/api/auth/dev-login/route')
    const authRoute = await import('@/app/api/auth/[...all]/route')

    expect(authMod.isGitHubOAuthConfigured()).toBe(false)
    expect(authMod.getAuthOptions()).not.toBeNull()

    // 1. 局域网 IP 验证口令（含小写与空格格式），签发真实管理员 Cookie
    devAuth.ensureDevLoginChallenge({ forceRefresh: true, silent: true })
    const adminCode = devAuth.peekDevLoginCodeForTest()
    assert.ok(adminCode)
    const formattedInput = `${adminCode.slice(0, 4).toLowerCase()} ${adminCode.slice(4).toLowerCase()}`

    const loginRes = await devRoute.POST(
      new Request('http://192.168.1.50:3000/api/auth/dev-login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: '192.168.1.50:3000',
          origin: 'http://192.168.1.50:3000',
        },
        body: JSON.stringify({ code: formattedInput, role: 'admin' }),
      }),
    )
    expect(loginRes.status).toBe(200)
    const setCookie = loginRes.headers.get('set-cookie')
    assert.ok(setCookie)
    expect(setCookie).toContain('better-auth.session_token=')
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).not.toContain('Secure')

    // 重放同一口令立即失败
    const replayRes = await devRoute.POST(
      new Request('http://192.168.1.50:3000/api/auth/dev-login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: '192.168.1.50:3000',
          origin: 'http://192.168.1.50:3000',
        },
        body: JSON.stringify({ code: adminCode, role: 'admin' }),
      }),
    )
    expect(replayRes.status).toBe(401)

    const cookiePair = setCookie.split(';')[0]
    nextMocks.requestHeaders = new Headers({ cookie: cookiePair })

    // 2. 通过 proxy.ts 与真实 Better Auth getAdminSession 核验
    const proxyRes = proxy(
      new NextRequest('http://192.168.1.50:3000/api/admin/media', {
        headers: { cookie: cookiePair },
      }),
    )
    expect(proxyRes.status).not.toBe(401)

    const adminSession = await authMod.getAdminSession()
    assert.ok(adminSession)
    expect(adminSession.user.id).toBe('dev-local-admin')

    // 3. 局域网同源退出登录（revokeSession）应放行，跨源退出登录仍被拒绝
    const evilRevoke = await authRoute.POST(
      new Request('http://192.168.1.50:3000/api/auth/revoke-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: '192.168.1.50:3000',
          origin: 'https://evil.example',
          cookie: cookiePair,
        },
        body: JSON.stringify({ token: adminSession.session.token }),
      }),
    )
    expect(evilRevoke.status).toBe(403)

    const lanRevoke = await authRoute.POST(
      new Request('http://192.168.1.50:3000/api/auth/revoke-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: '192.168.1.50:3000',
          origin: 'http://192.168.1.50:3000',
          cookie: cookiePair,
        },
        body: JSON.stringify({ token: adminSession.session.token }),
      }),
    )
    expect(lanRevoke.status).toBe(200)

    // 会话已撤销，再次检查后台会话返回 null
    vi.resetModules()
    const authModAfterSignOut = await import('./auth')
    expect(await authModAfterSignOut.getAdminSession()).toBeNull()

    // 4. 签发普通成员会话：getAuthSession 返回非管理员，getAdminSession 严格返回 null
    const devAuthFresh = await import('./dev-auth')
    const devRouteFresh = await import('@/app/api/auth/dev-login/route')
    devAuthFresh.ensureDevLoginChallenge({ forceRefresh: true, silent: true })
    const memberCode = devAuthFresh.peekDevLoginCodeForTest()
    assert.ok(memberCode)

    const memberLogin = await devRouteFresh.POST(
      new Request('http://192.168.1.50:3000/api/auth/dev-login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: '192.168.1.50:3000',
          origin: 'http://192.168.1.50:3000',
        },
        body: JSON.stringify({ code: memberCode, role: 'member' }),
      }),
    )
    expect(memberLogin.status).toBe(200)
    const memberCookie = memberLogin.headers.get('set-cookie')!.split(';')[0]
    nextMocks.requestHeaders = new Headers({ cookie: memberCookie })

    const memberViewer = await authModAfterSignOut.getAuthSession()
    assert.ok(memberViewer)
    expect(memberViewer.isAdmin).toBe(false)
    expect(await authModAfterSignOut.getAdminSession()).toBeNull()
  })
})
