// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { decryptSecret, encryptSecret, maskSecret } from './secret-box'

describe('secret-box 服务端凭据加密工具', () => {
  it('使用主密钥与上下文派生密钥完成 v2 AES-256-GCM 加解密并校验篡改', () => {
    const encrypted = encryptSecret('sk-live-1234567890abcdef', 'master-secret-key', 'agent:provider:v1')
    expect(encrypted.startsWith('v2:')).toBe(true)
    expect(encrypted).not.toContain('sk-live-')

    expect(decryptSecret(encrypted, 'master-secret-key', 'agent:provider:v1')).toBe('sk-live-1234567890abcdef')
    expect(() => decryptSecret(encrypted, 'wrong-secret-key', 'agent:provider:v1')).toThrow()
    expect(() => decryptSecret(encrypted, 'master-secret-key', 'media:storage:v1')).toThrow()
    const parts = encrypted.split(':')
    const flipped = `${parts[0]}:${parts[1]}:${parts[2]}:${parts[3]}:${parts[4][0] === 'A' ? 'B' : 'A'}${parts[4].slice(1)}`
    expect(() => decryptSecret(flipped, 'master-secret-key', 'agent:provider:v1')).toThrow()
    expect(() => decryptSecret('v1:abc:def:ghi', 'master-secret-key', 'agent:provider:v1')).toThrow('加密凭据格式不受支持')
  })

  it('生成仅保留末尾 4 位的脱敏掩码', () => {
    expect(maskSecret('sk-1234567890abcd')).toBe('sk-••••abcd')
    expect(maskSecret('secret-token-xyz1')).toBe('••••xyz1')
    expect(maskSecret('short')).toBe('••••••••')
  })

  it('支持 v2 记录级 AAD 绑定（阻断跨行密文移植）与主密钥轮换回退', () => {
    const encrypted = encryptSecret('sk-bound-secret', 'old-master-key', 'agent:provider:v1', {
      aad: 'provider:row-a',
    })
    expect(encrypted.startsWith('v2:')).toBe(true)

    expect(
      decryptSecret(encrypted, 'old-master-key', 'agent:provider:v1', { aad: 'provider:row-a' }),
    ).toBe('sk-bound-secret')

    // 移植到其他记录 ID 时 AAD 校验失败
    expect(() =>
      decryptSecret(encrypted, 'old-master-key', 'agent:provider:v1', { aad: 'provider:row-b' }),
    ).toThrow()

    // 主密钥轮换后，通过 fallbackMasterSecrets 仍可无缝解密旧密钥 v2 密文
    expect(
      decryptSecret(encrypted, 'new-master-key', 'agent:provider:v1', {
        aad: 'provider:row-a',
        fallbackMasterSecrets: ['old-master-key'],
      }),
    ).toBe('sk-bound-secret')
  })
})
