// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { decryptSecret, encryptSecret, maskSecret } from './secret-box'

describe('secret-box 服务端凭据加密工具', () => {
  it('使用主密钥与上下文派生密钥完成 AES-256-GCM 加解密并校验篡改', () => {
    const encrypted = encryptSecret('sk-live-1234567890abcdef', 'master-secret-key', 'agent:provider:v1')
    expect(encrypted.startsWith('v1:')).toBe(true)
    expect(encrypted).not.toContain('sk-live-')

    expect(decryptSecret(encrypted, 'master-secret-key', 'agent:provider:v1')).toBe('sk-live-1234567890abcdef')
    expect(() => decryptSecret(encrypted, 'wrong-secret-key', 'agent:provider:v1')).toThrow()
    expect(() => decryptSecret(encrypted, 'master-secret-key', 'media:storage:v1')).toThrow()
    const parts = encrypted.split(':')
    const flipped = `${parts[0]}:${parts[1]}:${parts[2]}:${parts[3][0] === 'A' ? 'B' : 'A'}${parts[3].slice(1)}`
    expect(() => decryptSecret(flipped, 'master-secret-key', 'agent:provider:v1')).toThrow()
  })

  it('生成仅保留末尾 4 位的脱敏掩码', () => {
    expect(maskSecret('sk-1234567890abcd')).toBe('sk-••••abcd')
    expect(maskSecret('secret-token-xyz1')).toBe('••••xyz1')
    expect(maskSecret('short')).toBe('••••••••')
  })
})
