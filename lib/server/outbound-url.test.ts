// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { validateOutboundEndpointUrl } from './outbound-url'

describe('出站服务地址 SSRF 防护（validateOutboundEndpointUrl）', () => {
  it('始终拦截云元数据地址（含 IPv4-mapped IPv6 十六进制形式）与非 HTTP(S) 协议', () => {
    expect(validateOutboundEndpointUrl('http://169.254.169.254/latest/meta-data/')).toMatchObject({ ok: false })
    expect(validateOutboundEndpointUrl('http://[::ffff:169.254.169.254]/latest/meta-data/')).toMatchObject({ ok: false })
    expect(validateOutboundEndpointUrl('http://[::ffff:a9fe:a9fe]/latest/meta-data/')).toMatchObject({ ok: false })
    expect(validateOutboundEndpointUrl('http://metadata.google.internal/computeMetadata/v1/')).toMatchObject({ ok: false })
    expect(validateOutboundEndpointUrl('http://100.100.100.200/latest/meta-data/')).toMatchObject({ ok: false })
    expect(validateOutboundEndpointUrl('file:///etc/passwd')).toMatchObject({ ok: false })
  })

  it('self-hosted 允许本地调试地址，serverless 环境阻断回环与内网保留网段（含 IPv4-mapped IPv6）', () => {
    expect(validateOutboundEndpointUrl('http://127.0.0.1:11434/v1', {})).toMatchObject({ ok: true })
    expect(validateOutboundEndpointUrl('http://localhost:9000', {})).toMatchObject({ ok: true })

    const serverlessEnv = { VERCEL: '1' }
    expect(validateOutboundEndpointUrl('http://127.0.0.1:11434/v1', serverlessEnv)).toMatchObject({ ok: false })
    expect(validateOutboundEndpointUrl('http://[::ffff:127.0.0.1]/v1', serverlessEnv)).toMatchObject({ ok: false })
    expect(validateOutboundEndpointUrl('http://[::ffff:10.0.0.5]/v1', serverlessEnv)).toMatchObject({ ok: false })
    expect(validateOutboundEndpointUrl('http://localhost:9000', serverlessEnv)).toMatchObject({ ok: false })
    expect(validateOutboundEndpointUrl('http://10.0.0.5:8080', serverlessEnv)).toMatchObject({ ok: false })
    expect(validateOutboundEndpointUrl('http://192.168.1.10/api', serverlessEnv)).toMatchObject({ ok: false })
    expect(validateOutboundEndpointUrl('https://api.openai.com/v1', serverlessEnv)).toMatchObject({ ok: true })
  })
})
