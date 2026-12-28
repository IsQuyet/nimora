// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { is } from 'drizzle-orm'
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'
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

describe('全仓架构一致性守门（Architecture Fitness Tests）', () => {
  it('关键公开与后台路由均具备必备错误、404 与加载骨架屏边界文件', () => {
    const requiredBoundaryFiles = [
      'app/not-found.tsx',
      'app/error.tsx',
      'app/admin/(protected)/loading.tsx',
      'app/(public)/blog/loading.tsx',
      'app/(public)/blog/[id]/loading.tsx',
      'app/(public)/gallery/loading.tsx',
      'app/(public)/search/loading.tsx',
    ]

    const missing = requiredBoundaryFiles.filter(rel => !existsSync(join(ROOT, rel)))
    expect(missing).toEqual([])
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

    const missing = discovered.filter(key => !registered.has(key))
    expect(missing).toEqual([])
  })

  it('所有独立 Node CLI 脚本（scripts/*.ts）的运行期依赖树禁止引入 server-only 或 Next Web 运行时模块', () => {
    const scriptFiles = walkFiles(join(ROOT, 'scripts')).filter(isSourceFile)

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
})
