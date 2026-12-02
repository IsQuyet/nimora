// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  getAdminSession: vi.fn(),
  requireAdminSession: vi.fn(),
  withDatabase: vi.fn(),
  getSharedDatabase: vi.fn(),
}))

vi.mock('next/server', async importOriginal => ({
  ...(await importOriginal<typeof import('next/server')>()),
  connection: vi.fn(async () => {}),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}))

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({ get: () => undefined, set: vi.fn() })),
  headers: vi.fn(async () => new Headers()),
}))

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
}))

vi.mock('@/lib/i18n/server', () => ({
  getRequestLocale: vi.fn(async () => 'en'),
}))

vi.mock('@/lib/server/database', () => ({
  withDatabase: mocks.withDatabase,
  getSharedDatabase: mocks.getSharedDatabase,
  openDatabase: vi.fn(() => {
    throw new Error('SECURITY_BREACH: unauthorized caller opened database directly')
  }),
}))

vi.mock('@/modules/auth/server/auth', () => ({
  getAuthSession: mocks.getAuthSession,
  getAdminSession: mocks.getAdminSession,
  requireAdminSession: mocks.requireAdminSession,
}))

const ROOT = resolve(__dirname, '..')
const ORIGIN = 'http://localhost:3000'
const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

const PUBLIC_OR_MEMBER_SERVER_ACTIONS = new Set([
  'lib/i18n/actions.ts#setLocalePreferenceAction',
  'modules/comments/server/actions/comments.ts#createCommentAction',
  'modules/comments/server/actions/comments.ts#updateOwnCommentAction',
  'modules/comments/server/actions/comments.ts#deleteCommentAction',
])

const MEMBER_ONLY_SERVER_ACTIONS = new Set([
  'modules/comments/server/actions/comments.ts#createCommentAction',
  'modules/comments/server/actions/comments.ts#updateOwnCommentAction',
  'modules/comments/server/actions/comments.ts#deleteCommentAction',
])

function walkFiles(dir: string): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...walkFiles(full))
    } else {
      results.push(full)
    }
  }
  return results
}

function toPosixRelative(filePath: string): string {
  return relative(ROOT, filePath).replaceAll('\\', '/')
}

function hasUseServerDirective(filePath: string): boolean {
  const head = readFileSync(filePath, 'utf8').trimStart()
  return head.startsWith("'use server'") || head.startsWith('"use server"')
}

const NON_ADMIN_MEMBER_SESSION = {
  session: { id: 'member-session-1', userId: 'member-user-1' },
  user: { id: 'member-user-1', name: 'Regular Member', email: 'member@example.com' },
  isAdmin: false,
  blocked: false,
}

beforeEach(() => {
  vi.stubEnv('SITE_URL', ORIGIN)
  vi.stubEnv('DATABASE_URL', 'postgres://127.0.0.1:5432/nimora_auth_matrix')
  vi.stubEnv('AUTH_SECRET', 'auth-matrix-test-secret-0123456789')
  mocks.withDatabase.mockReset().mockImplementation(() => {
    throw new Error('SECURITY_BREACH: unauthorized caller reached withDatabase()')
  })
  mocks.getSharedDatabase.mockReset().mockImplementation(() => {
    throw new Error('SECURITY_BREACH: unauthorized caller reached getSharedDatabase()')
  })
  mocks.getAuthSession.mockReset().mockResolvedValue(null)
  mocks.getAdminSession.mockReset().mockResolvedValue(null)
  mocks.requireAdminSession.mockReset().mockImplementation(() => {
    throw new Error('NEXT_REDIRECT:/admin/login')
  })
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('物理 Default-Deny 与全仓后台越权自动化压测矩阵', () => {
  it('app/admin 下除 (auth)/login 外，所有页面均物理落入 (protected) Route Group', () => {
    const adminPages = walkFiles(join(ROOT, 'app', 'admin'))
      .filter(file => /[/\\]page\.tsx$/.test(file))
      .map(toPosixRelative)

    expect(adminPages.length).toBeGreaterThanOrEqual(8)

    for (const page of adminPages) {
      const isLogin = page === 'app/admin/(auth)/login/page.tsx'
      const isProtected = page.startsWith('app/admin/(protected)/')
      expect(isLogin || isProtected, `发现未受 (protected) 布局保护的后台页面：${page}`).toBe(true)
    }
  })

  it('自动枚举全部管理端 API 路由（app/api/admin/** 与 app/admin/**/route.ts），匿名与普通成员一律返回 401/403 且绝不触达数据库', async () => {
    const routeFiles = [
      ...walkFiles(join(ROOT, 'app', 'api', 'admin')),
      ...walkFiles(join(ROOT, 'app', 'admin')),
    ]
      .filter(file => /[/\\]route\.ts$/.test(file))
      .sort()

    expect(routeFiles.length).toBeGreaterThanOrEqual(5)

    for (const file of routeFiles) {
      const rel = toPosixRelative(file)
      const mod = (await import(pathToFileURL(file).href)) as Record<string, unknown>
      const handlers = HTTP_METHODS.filter(method => typeof mod[method] === 'function')
      expect(handlers.length, `${rel} 应至少导出一个 HTTP 方法`).toBeGreaterThan(0)

      for (const method of handlers) {
        const handler = mod[method] as (
          request: Request,
          context: { params: Promise<Record<string, string>> },
        ) => Promise<Response>

        for (const role of ['anonymous', 'non-admin-member'] as const) {
          mocks.withDatabase.mockClear()
          mocks.getSharedDatabase.mockClear()
          mocks.getAuthSession.mockResolvedValue(role === 'anonymous' ? null : NON_ADMIN_MEMBER_SESSION)
          mocks.getAdminSession.mockResolvedValue(null)

          const headers: Record<string, string> = { origin: ORIGIN }
          const init: RequestInit = { method, headers }
          if (method !== 'GET') {
            headers['content-type'] = 'application/json'
            init.body = JSON.stringify({})
          }

          const request = new Request(`${ORIGIN}/api/admin/matrix-probe`, init)
          const response = await handler(request, {
            params: Promise.resolve({ id: '11111111-1111-4111-8111-111111111111' }),
          })

          expect(
            [401, 403],
            `${rel} [${method}] 在 ${role} 身份下应返回 401/403，实际返回 ${response.status}`,
          ).toContain(response.status)
          expect(mocks.withDatabase, `${rel} [${method}] 未鉴权即触达 withDatabase`).not.toHaveBeenCalled()
          expect(
            mocks.getSharedDatabase,
            `${rel} [${method}] 未鉴权即触达 getSharedDatabase`,
          ).not.toHaveBeenCalled()
        }
      }
    }
  }, 30_000)

  it('自动枚举全仓所有 "use server" 导出函数，所有管理端 Server Action 均先鉴权拒绝匿名与普通成员且零数据库访问', async () => {
    const serverActionFiles = [
      ...walkFiles(join(ROOT, 'modules')),
      ...walkFiles(join(ROOT, 'lib')),
    ]
      .filter(file => file.endsWith('.ts') && !file.endsWith('.test.ts') && hasUseServerDirective(file))
      .sort()

    expect(serverActionFiles.length).toBeGreaterThanOrEqual(12)

    let checkedAdminActions = 0

    for (const file of serverActionFiles) {
      const rel = toPosixRelative(file)
      const mod = (await import(pathToFileURL(file).href)) as Record<string, unknown>
      const exportedFunctions = Object.entries(mod).filter(([, value]) => typeof value === 'function')

      for (const [exportName, fn] of exportedFunctions) {
        const key = `${rel}#${exportName}`
        const action = fn as (...args: unknown[]) => Promise<unknown>

        if (MEMBER_ONLY_SERVER_ACTIONS.has(key)) {
          // 成员级评论操作至少必须拒绝匿名请求（传入合法 UUID 避免前置参数短路）
          mocks.withDatabase.mockClear()
          mocks.getSharedDatabase.mockClear()
          mocks.getAuthSession.mockResolvedValue(null)
          mocks.getAdminSession.mockResolvedValue(null)

          const res = (await action({
            id: '11111111-1111-4111-8111-111111111111',
            postId: '11111111-1111-4111-8111-111111111111',
            body: 'Unauthorized probe comment',
          })) as Record<string, unknown>

          expect(res.status, `${key} 匿名调用必须失败`).toBe('error')
          expect(res.signInRequired, `${key} 匿名调用应要求登录`).toBe(true)
          expect(mocks.withDatabase, `${key} 匿名调用不应触达数据库`).not.toHaveBeenCalled()
          continue
        }

        if (PUBLIC_OR_MEMBER_SERVER_ACTIONS.has(key)) {
          continue
        }

        checkedAdminActions += 1

        for (const role of ['anonymous', 'non-admin-member'] as const) {
          mocks.withDatabase.mockClear()
          mocks.getSharedDatabase.mockClear()
          mocks.getAuthSession.mockResolvedValue(role === 'anonymous' ? null : NON_ADMIN_MEMBER_SESSION)
          mocks.getAdminSession.mockResolvedValue(null)

          const result = (await action(
            {
              id: '11111111-1111-4111-8111-111111111111',
              postId: '11111111-1111-4111-8111-111111111111',
              protocol: 'openai-responses',
              status: 'published',
            },
            { status: 'idle' },
            { status: 'idle' },
          )) as Record<string, unknown> | undefined

          expect(result, `${key} (${role}) 应返回显式拒绝对象`).toBeTruthy()
          const rejected =
            result?.signInRequired === true ||
            result?.authorized === false ||
            result?.status === 'error' ||
            result?.ok === false
          expect(
            rejected,
            `${key} (${role}) 未按默认拒绝拦截，实际返回：${JSON.stringify(result)}`,
          ).toBe(true)
          expect(
            result?.signInRequired === true || result?.authorized === false,
            `${key} (${role}) 应先于参数校验返回未授权信号（signInRequired/authorized:false），实际返回：${JSON.stringify(result)}`,
          ).toBe(true)
          expect(mocks.withDatabase, `${key} (${role}) 未鉴权即触达 withDatabase`).not.toHaveBeenCalled()
          expect(
            mocks.getSharedDatabase,
            `${key} (${role}) 未鉴权即触达 getSharedDatabase`,
          ).not.toHaveBeenCalled()
        }
      }
    }

    expect(checkedAdminActions).toBeGreaterThanOrEqual(25)
  }, 30_000)
})
