// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { is } from 'drizzle-orm'
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core'
import { describe, expect, it, vi } from 'vitest'
import { SECRET_REENCRYPTION_REGISTRY } from '@/modules/system/server/reencrypt'

const ROOT = resolve(__dirname, '..')

function walkFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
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

function isSourceFile(filePath: string): boolean {
  return /\.(ts|tsx)$/.test(filePath) && !/\.test\.(ts|tsx)$/.test(filePath)
}

function isClientComponent(source: string): boolean {
  const head = source.trimStart()
  return head.startsWith("'use client'") || head.startsWith('"use client"')
}

function extractRuntimeModuleSpecifiers(source: string): string[] {
  const specs: string[] = []
  // 去掉注释避免误匹配注释中的示例代码
  const cleaned = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  // 1. 副作用导入：import 'server-only'
  for (const match of cleaned.matchAll(/(?:^|[\n;])\s*import\s+['"]([^'"]+)['"]/g)) {
    specs.push(match[1])
  }
  // 2. 非纯类型 import / export ... from '...'
  for (const match of cleaned.matchAll(
    /(?:^|[\n;])\s*(?:import|export)\s+(?!type\b)[\s\S]*?\bfrom\s+['"]([^'"]+)['"]/g,
  )) {
    specs.push(match[1])
  }
  // 3. 动态 import('...')
  for (const match of cleaned.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    specs.push(match[1])
  }
  return specs
}

function resolveLocalTsModule(fromFile: string, specifier: string): string | null {
  let base: string | null = null
  if (specifier.startsWith('@/')) {
    base = join(ROOT, specifier.slice(2))
  } else if (specifier.startsWith('./') || specifier.startsWith('../')) {
    base = resolve(dirname(fromFile), specifier)
  } else {
    return null
  }

  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mts`,
    `${base}.js`,
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate) && !candidate.endsWith('.d.ts')) {
      return candidate
    }
  }
  return null
}

/**
 * 仅做只读数据拉取、不触发写操作反馈的客户端组件白名单（每项须注明原因）。
 * 任何新增的写操作表单/管理面板导入 `server/actions/` 时，必须接入 `useActionFeedback` / `useActionStateToast` / `toast`。
 */
const READ_ONLY_CLIENT_ACTION_CALLERS = new Set([
  'modules/posts/ui/blog-post-inline-shell.tsx', // 仅只读拉取草稿并内联渲染加载错误卡片
  'modules/posts/ui/post-image-dialog.tsx', // 仅拉取媒体库只读列表
  'modules/posts/ui/post-metadata-form.tsx', // 仅拉取封面媒体库只读列表
  'modules/posts/ui/post-versions-drawer.tsx', // 仅只读拉取修订历史列表与快照
])

describe('全仓架构一致性守门（Architecture Fitness Tests）', () => {
  it('关键公开与后台路由均具备必备错误、404 与加载骨架屏边界文件', () => {
    const requiredBoundaryFiles = [
      'app/not-found.tsx',
      'app/error.tsx',
      'app/admin/(protected)/loading.tsx',
      'app/blog/loading.tsx',
      'app/blog/[id]/loading.tsx',
      'app/gallery/loading.tsx',
      'app/search/loading.tsx',
    ]

    const missing = requiredBoundaryFiles.filter(rel => !existsSync(join(ROOT, rel)))
    expect(missing).toEqual([])
  })

  it('所有导入 server/actions/ 的写操作客户端组件均已接入统一通知通道', () => {
    const roots = [join(ROOT, 'modules'), join(ROOT, 'components'), join(ROOT, 'app')]
    const offenders: string[] = []

    for (const root of roots) {
      for (const file of walkFiles(root)) {
        if (!isSourceFile(file)) continue
        const source = readFileSync(file, 'utf8')
        if (!isClientComponent(source)) continue
        if (!source.includes('server/actions/')) continue

        const rel = toPosixRelative(file)
        if (READ_ONLY_CLIENT_ACTION_CALLERS.has(rel)) continue

        const hasFeedbackChannel =
          source.includes('useActionFeedback') ||
          source.includes('useActionStateToast') ||
          /from ['"]sonner['"]/.test(source)

        if (!hasFeedbackChannel) {
          offenders.push(rel)
        }
      }
    }

    expect(offenders).toEqual([])
  })

  it('所有 Server Action 与 API Route 均通过 lib/server/revalidate.ts 统一执行缓存失效，不直接调用 revalidatePath', () => {
    const scanDirs = [join(ROOT, 'modules'), join(ROOT, 'app', 'api')]
    const offenders: string[] = []

    for (const dir of scanDirs) {
      for (const file of walkFiles(dir)) {
        if (!isSourceFile(file)) continue
        const rel = toPosixRelative(file)
        const isActionOrApi =
          rel.includes('/server/actions/') || rel.startsWith('app/api/')
        if (!isActionOrApi) continue

        const source = readFileSync(file, 'utf8')
        if (/from ['"]next\/cache['"]/.test(source) && /\brevalidatePath\b/.test(source)) {
          offenders.push(rel)
        }
      }
    }

    expect(offenders).toEqual([])
  })

  it('LLM、对象存储与评论 Webhook 凭据 Action 在收到非法参数或底层异常时不向前端泄漏 ZodError JSON 或数据库报错原文', async () => {
    vi.doMock('@/modules/auth/server/admin', () => ({
      withAdmin: async <T,>(op: () => Promise<T> | T) => ({ authorized: true as const, value: await op() }),
    }))
    vi.doMock('@/modules/preferences/server/locale', () => ({
      getRequestLocale: async () => 'zh' as const,
    }))
    vi.doMock('@/lib/server/database', () => ({
      withDatabase: async <T,>(op: (db: unknown) => Promise<T> | T) => op({}),
    }))
    vi.doMock('next/cache', () => ({
      revalidatePath: vi.fn(),
    }))

    const { deleteLlmProviderAction, saveLlmProviderAction } = await import(
      '@/modules/llm/server/actions/providers'
    )
    const { saveMediaStorageSettingsAction } = await import(
      '@/modules/media/server/actions/storage'
    )
    const { saveCommentWebhookSettingsAction } = await import(
      '@/modules/comments/server/actions/webhook'
    )

    const badUuidResult = await deleteLlmProviderAction('not-a-valid-uuid')
    expect(badUuidResult.status).toBe('error')
    if (badUuidResult.status === 'error') {
      expect(badUuidResult.message).not.toContain('syntax for type uuid')
      expect(badUuidResult.message.trim().startsWith('[')).toBe(false)
    }

    const badProviderResult = await saveLlmProviderAction({
      name: '',
      protocol: 'openai-chat',
      baseUrl: '',
      apiKey: '',
      enabled: true,
    })
    expect(badProviderResult.status).toBe('error')
    if (badProviderResult.status === 'error') {
      expect(badProviderResult.message.trim().startsWith('[')).toBe(false)
    }

    const badStorageResult = await saveMediaStorageSettingsAction({
      mode: 's3',
      bucket: '',
      region: 'auto',
      endpoint: '',
      accessKeyId: '',
      keyPrefix: 'media',
      forcePathStyle: false,
    })
    expect(badStorageResult.status).toBe('error')
    if (badStorageResult.status === 'error') {
      expect(badStorageResult.message.trim().startsWith('[')).toBe(false)
    }

    const badWebhookResult = await saveCommentWebhookSettingsAction({
      enabled: true,
      webhookUrl: 'http://127.0.0.1:8080/hook',
    })
    expect(badWebhookResult.status).toBe('error')
    if (badWebhookResult.status === 'error') {
      expect(badWebhookResult.message.trim().startsWith('[')).toBe(false)
    }

    vi.doUnmock('@/modules/auth/server/admin')
    vi.doUnmock('@/modules/preferences/server/locale')
    vi.doUnmock('@/lib/server/database')
    vi.doUnmock('next/cache')
  })

  it('全仓 modules/agent/** 物理零信任：禁止接触加密主密钥、凭据模块、顶层人类管理面与 process.env', () => {
    const forbiddenPatterns = [
      '@/lib/server/secret-box',
      '@/modules/auth/server/master-secret',
      '@/modules/auth/server/secret-crypto',
      '@/modules/auth/server/users',
      '@/modules/auth/server/ip-controls',
      '@/modules/media/server/credentials-storage',
      '@/modules/comments/server/credentials-webhook',
      '@/modules/llm/',
      '@/modules/system/',
      '@/modules/access/',
      '@/modules/agent-policy/',
      'decryptStoredSecret',
      'encryptStoredSecret',
      'getAuthSecret',
      'process.env',
    ]

    const targetFiles = walkFiles(join(ROOT, 'modules/agent')).filter(isSourceFile)
    expect(targetFiles.length).toBeGreaterThan(0)

    const offenders: Array<{ file: string; pattern: string }> = []
    for (const file of targetFiles) {
      const source = readFileSync(file, 'utf8')
      for (const pattern of forbiddenPatterns) {
        if (source.includes(pattern)) {
          offenders.push({ file: toPosixRelative(file), pattern })
        }
      }
    }

    expect(offenders).toEqual([])
  })

  it('全仓 Drizzle Schema 中所有含 encrypted / secret 的密文列均已登记进声明式重加密注册表（防主密钥轮换遗漏）', async () => {
    const registered = new Set(
      SECRET_REENCRYPTION_REGISTRY.map(entry => `${entry.tableName}.${entry.columnName}`),
    )

    const schemaFiles = walkFiles(join(ROOT, 'modules')).filter(file =>
      toPosixRelative(file).endsWith('/server/schema.ts'),
    )

    const discovered: string[] = []
    for (const file of schemaFiles) {
      const schemaModule = (await import(pathToFileURL(file).href)) as Record<string, unknown>
      for (const exported of Object.values(schemaModule)) {
        if (!is(exported, PgTable)) continue
        const config = getTableConfig(exported)
        for (const column of config.columns) {
          const columnName = column.name
          if (columnName.includes('encrypted') || (columnName.includes('secret') && !columnName.endsWith('_mask'))) {
            discovered.push(`${config.name}.${columnName}`)
          }
        }
      }
    }

    expect(discovered.length).toBeGreaterThanOrEqual(3)
    const missing = discovered.filter(key => !registered.has(key))
    expect(missing).toEqual([])
  })

  it('全仓所有模块后台 Server Action 文件均统一经 runAdminAction 收口（动态扫描，零漏网）', () => {
    const actionFiles = walkFiles(join(ROOT, 'modules')).filter(file => {
      if (!isSourceFile(file)) return false
      const rel = toPosixRelative(file)
      if (!rel.includes('/server/actions/')) return false
      const head = readFileSync(file, 'utf8').trimStart()
      return head.startsWith("'use server'") || head.startsWith('"use server"')
    })

    expect(actionFiles.length).toBeGreaterThanOrEqual(15)

    const offenders = actionFiles
      .filter(file => {
        const source = readFileSync(file, 'utf8')
        return !/\brunAdminAction\s*[<(]/.test(source)
      })
      .map(toPosixRelative)

    expect(offenders).toEqual([])
  })

  it('所有独立 Node CLI 脚本（scripts/*.ts）的运行期依赖树禁止引入 server-only 或 Next Web 运行时模块', () => {
    const scriptFiles = walkFiles(join(ROOT, 'scripts')).filter(isSourceFile)
    expect(scriptFiles.length).toBeGreaterThanOrEqual(4)

    const violations: string[] = []

    for (const entryFile of scriptFiles) {
      const visited = new Set<string>()
      const queue: Array<{ file: string; chain: string[] }> = [
        { file: entryFile, chain: [toPosixRelative(entryFile)] },
      ]

      while (queue.length > 0) {
        const current = queue.shift()!
        if (visited.has(current.file)) continue
        visited.add(current.file)

        const source = readFileSync(current.file, 'utf8')
        for (const specifier of extractRuntimeModuleSpecifiers(source)) {
          if (specifier === 'server-only' || specifier.startsWith('next/')) {
            violations.push(`${current.chain.join(' -> ')} -> ${specifier}`)
            continue
          }
          const resolved = resolveLocalTsModule(current.file, specifier)
          if (resolved && !visited.has(resolved)) {
            queue.push({ file: resolved, chain: [...current.chain, toPosixRelative(resolved)] })
          }
        }
      }
    }

    expect(violations).toEqual([])
  })

  it('全仓 JS 视口断点与指针媒体查询统一收口到 lib/breakpoints.ts，禁止在业务代码中手写尺寸断点', () => {
    const roots = [join(ROOT, 'app'), join(ROOT, 'components'), join(ROOT, 'modules'), join(ROOT, 'hooks')]
    const offenders: string[] = []
    const literalMediaQueryPattern = /matchMedia\s*\(\s*['"`][^'"`]*(?:min-width|max-width|pointer:)[^'"`]*['"`]\s*\)/

    for (const root of roots) {
      for (const file of walkFiles(root)) {
        if (!isSourceFile(file)) continue
        const source = readFileSync(file, 'utf8')
        if (literalMediaQueryPattern.test(source)) {
          offenders.push(toPosixRelative(file))
        }
      }
    }

    expect(offenders).toEqual([])
  })
})
