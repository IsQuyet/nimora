// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { resolveTrustedClientIp } from './client-ip'

function makeRequest(headers: Record<string, string>) {
  return new Request('https://nimora.example/api/agent', { headers })
}

describe('可信来源 IP 解析（resolveTrustedClientIp）', () => {
  it('默认 off 时拒绝盲信任何客户端可伪造头（X-Forwarded-For / CF-Connecting-IP / X-Real-IP）', () => {
    const req = makeRequest({
      'x-forwarded-for': '1.2.3.4, 5.6.7.8',
      'cf-connecting-ip': '198.51.100.7',
      'x-real-ip': '192.0.2.15',
    })
    expect(resolveTrustedClientIp(req, { mode: 'off' }, {})).toBe('unknown')
    expect(resolveTrustedClientIp(req, undefined, {})).toBe('unknown')
  })

  it('配置 header 模式时仅读取管理员指定的受信任请求头（如 Cloudflare 场景）', () => {
    const req = makeRequest({
      'cf-connecting-ip': '203.0.113.9',
      'x-real-ip': '198.51.100.2',
    })
    expect(
      resolveTrustedClientIp(req, { mode: 'header', customHeader: 'cf-connecting-ip' }, {}),
    ).toBe('203.0.113.9')
    expect(
      resolveTrustedClientIp(req, { mode: 'header', customHeader: 'x-missing-header' }, {}),
    ).toBe('unknown')
  })

  it('Vercel 环境自动信任 x-vercel-forwarded-for 并规范化大小写与方括号', () => {
    const req = makeRequest({
      'x-vercel-forwarded-for': '[2001:DB8::1], 10.0.0.1',
      'cf-connecting-ip': '203.0.113.50',
    })
    expect(resolveTrustedClientIp(req, { mode: 'off' }, { VERCEL: '1' })).toBe('2001:db8::1')
  })

  it('自托管配置 standard 模式时读取 X-Real-IP 或 X-Forwarded-For 最右一跳，忽略伪造 CF-Connecting-IP', () => {
    const spoofedCf = makeRequest({
      'cf-connecting-ip': '8.8.8.8',
      'x-real-ip': '192.0.2.15',
    })
    expect(resolveTrustedClientIp(spoofedCf, { mode: 'standard' }, {})).toBe('192.0.2.15')

    const xff = makeRequest({ 'x-forwarded-for': 'spoofed, 1.2.3.4, 198.51.100.44' })
    expect(resolveTrustedClientIp(xff, { mode: 'standard' }, {})).toBe('198.51.100.44')

    const malicious = makeRequest({ 'x-real-ip': '1.2.3.4; DROP TABLE users;' })
    expect(resolveTrustedClientIp(malicious, { mode: 'standard' }, {})).toBe('unknown')
  })
})
