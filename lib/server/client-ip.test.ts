// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { resolveTrustedClientIp } from './client-ip'

function makeRequest(headers: Record<string, string>) {
  return new Request('https://nimora.example/api/agent', { headers })
}

describe('可信来源 IP 解析（resolveTrustedClientIp）', () => {
  it('未声明反代边界时拒绝盲信任何客户端可伪造头（X-Forwarded-For / CF-Connecting-IP / X-Real-IP）', () => {
    const req = makeRequest({
      'x-forwarded-for': '1.2.3.4, 5.6.7.8',
      'cf-connecting-ip': '198.51.100.7',
      'x-real-ip': '192.0.2.15',
    })
    expect(resolveTrustedClientIp(req, {})).toBe('unknown')
  })

  it('配置 TRUST_PROXY_IP_HEADER 时优先读取指定受信任请求头（如 Cloudflare 场景）', () => {
    const req = makeRequest({
      'cf-connecting-ip': '203.0.113.9',
      'x-real-ip': '198.51.100.2',
    })
    expect(resolveTrustedClientIp(req, { TRUST_PROXY_IP_HEADER: 'cf-connecting-ip' })).toBe('203.0.113.9')
  })

  it('Vercel 环境优先信任 x-vercel-forwarded-for 并规范化大小写与方括号', () => {
    const req = makeRequest({
      'x-vercel-forwarded-for': '[2001:DB8::1], 10.0.0.1',
      'cf-connecting-ip': '203.0.113.50',
    })
    expect(resolveTrustedClientIp(req, { VERCEL: '1' })).toBe('2001:db8::1')
  })

  it('自托管开启 TRUST_PROXY=1 时读取 X-Real-IP 或 X-Forwarded-For 最右一跳，忽略伪造 CF-Connecting-IP', () => {
    const spoofedCf = makeRequest({
      'cf-connecting-ip': '8.8.8.8',
      'x-real-ip': '192.0.2.15',
    })
    expect(resolveTrustedClientIp(spoofedCf, { TRUST_PROXY: '1' })).toBe('192.0.2.15')

    const xff = makeRequest({ 'x-forwarded-for': 'spoofed, 1.2.3.4, 198.51.100.44' })
    expect(resolveTrustedClientIp(xff, { TRUST_PROXY: '1' })).toBe('198.51.100.44')

    const malicious = makeRequest({ 'x-real-ip': '1.2.3.4; DROP TABLE users;' })
    expect(resolveTrustedClientIp(malicious, { TRUST_PROXY: '1' })).toBe('unknown')
  })
})
