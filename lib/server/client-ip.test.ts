// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { resolveTrustedClientIp } from './client-ip'

function makeRequest(headers: Record<string, string>) {
  return new Request('https://nimora.example/api/agent', { headers })
}

describe('可信来源 IP 解析（resolveTrustedClientIp）', () => {
  it('默认不信任客户端可伪造的 X-Forwarded-For 左跳，无反代头时返回 unknown', () => {
    const req = makeRequest({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8' })
    expect(resolveTrustedClientIp(req, {})).toBe('unknown')
  })

  it('配置 TRUST_PROXY_IP_HEADER 时优先读取指定受信任请求头', () => {
    const req = makeRequest({
      'x-custom-ip': '203.0.113.9',
      'x-real-ip': '198.51.100.2',
    })
    expect(resolveTrustedClientIp(req, { TRUST_PROXY_IP_HEADER: 'X-Custom-IP' })).toBe('203.0.113.9')
  })

  it('Vercel 环境优先信任 x-vercel-forwarded-for 并规范化大小写与方括号', () => {
    const req = makeRequest({
      'x-vercel-forwarded-for': '[2001:DB8::1], 10.0.0.1',
      'cf-connecting-ip': '203.0.113.50',
    })
    expect(resolveTrustedClientIp(req, { VERCEL: '1' })).toBe('2001:db8::1')
  })

  it('支持 Cloudflare cf-connecting-ip 与反代 x-real-ip', () => {
    expect(resolveTrustedClientIp(makeRequest({ 'cf-connecting-ip': '198.51.100.7' }), {})).toBe('198.51.100.7')
    expect(resolveTrustedClientIp(makeRequest({ 'x-real-ip': '192.0.2.15' }), {})).toBe('192.0.2.15')
  })

  it('自托管开启 TRUST_PROXY=1 时读取 X-Forwarded-For 最右一跳并过滤非法字符', () => {
    const req = makeRequest({ 'x-forwarded-for': 'spoofed, 1.2.3.4, 198.51.100.44' })
    expect(resolveTrustedClientIp(req, { TRUST_PROXY: '1' })).toBe('198.51.100.44')

    const malicious = makeRequest({ 'x-real-ip': '1.2.3.4; DROP TABLE users;' })
    expect(resolveTrustedClientIp(malicious, {})).toBe('unknown')
  })
})
