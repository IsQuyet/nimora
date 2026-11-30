// @vitest-environment node
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { describeDatabaseTarget } from './data-paths'

describe('describeDatabaseTarget', () => {
  it.each([
    'postgres://user:s3cret-pass@ep-example.neon.tech/neondb?sslmode=require',
    'postgresql://user:s3cret-pass@127.0.0.1:5432/nimora',
    '  POSTGRES://user:s3cret-pass@host/db',
  ])('不回显 PostgreSQL 连接串中的凭据与主机：%s', url => {
    const description = describeDatabaseTarget(url, { verbose: true })
    expect(description).toBe('PostgreSQL')
    expect(description).not.toContain('s3cret-pass')
    expect(description).not.toContain('user')
    expect(description).not.toContain('host')
  })

  it('嵌入式 PGlite 在默认/生产模式隐藏路径，仅在开发详情模式显示工作区内相对路径', () => {
    const insideWorkspace = join(process.cwd(), '.data', 'pgdata')
    expect(describeDatabaseTarget(insideWorkspace)).toBe('PGlite')
    expect(describeDatabaseTarget(insideWorkspace, { verbose: true })).toBe('PGlite (.data/pgdata)')
    expect(describeDatabaseTarget('/srv/nimora/.data/pgdata', { verbose: true })).toBe('PGlite')
  })
})
