// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { describeDatabaseTarget } from './data-paths'

describe('describeDatabaseTarget', () => {
  it.each([
    'postgres://user:s3cret-pass@ep-example.neon.tech/neondb?sslmode=require',
    'postgresql://user:s3cret-pass@127.0.0.1:5432/nimora',
    '  POSTGRES://user:s3cret-pass@host/db',
  ])('不回显 PostgreSQL 连接串中的凭据与主机：%s', url => {
    const description = describeDatabaseTarget(url)
    expect(description).toBe('PostgreSQL')
    expect(description).not.toContain('s3cret-pass')
    expect(description).not.toContain('user')
    expect(description).not.toContain('host')
  })

  it('嵌入式 PGlite 仅显示本地数据目录', () => {
    expect(describeDatabaseTarget('/srv/nimora/.data/pgdata')).toBe('PGlite（/srv/nimora/.data/pgdata）')
  })
})
