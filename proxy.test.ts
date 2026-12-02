// @vitest-environment node
import { NextRequest } from 'next/server'
import { describe, expect, it } from 'vitest'
import { config, proxy } from './proxy'

describe('Next.js 16 proxy.ts 管理端 API 边界默认拒绝', () => {
  it('matcher 覆盖所有 /api/admin/* 与文章导出路由', () => {
    expect(config.matcher).toContain('/api/admin/:path*')
    expect(config.matcher).toContain('/admin/posts/:id/export')
  })

  it('无 Better Auth 会话 Cookie 时直接返回 401 且附带 no-store', async () => {
    const request = new NextRequest('http://localhost:3000/api/admin/agent/models')
    const response = proxy(request)

    expect(response.status).toBe(401)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ error: 'Authentication required.' })
  })

  it('携带普通或 __Secure- 会话 Cookie 时放行至后端做完整数据库管理员鉴权', () => {
    const devRequest = new NextRequest('http://localhost:3000/api/admin/media', {
      headers: { cookie: 'better-auth.session_token=tok-123' },
    })
    expect(proxy(devRequest).status).toBe(200)

    const prodRequest = new NextRequest('https://nimora.example/api/admin/media', {
      headers: { cookie: '__Secure-better-auth.session_token=tok-456' },
    })
    expect(proxy(prodRequest).status).toBe(200)
  })
})
