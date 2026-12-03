// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { extractSafeErrorMessage, UserFacingError } from './user-facing-error'

describe('extractSafeErrorMessage', () => {
  it('显式业务错误返回原始文案', () => {
    expect(extractSafeErrorMessage(new UserFacingError('请先填写密钥。'))).toBe('请先填写密钥。')
  })

  it('ZodError 只提取首条单行 message 而不暴露 JSON 数组', () => {
    const schema = z.object({ name: z.string().min(1, { error: '名称不能为空。' }) })
    let caught: unknown
    try {
      schema.parse({ name: '' })
    } catch (error) {
      caught = error
    }
    const extracted = extractSafeErrorMessage(caught)
    expect(extracted).toBe('名称不能为空。')
    expect(extracted?.startsWith('[')).toBe(false)
  })

  it('未知底层错误返回 null 交由外层脱敏', () => {
    expect(extractSafeErrorMessage(new Error('invalid input syntax for type uuid: "bad"'))).toBeNull()
    expect(extractSafeErrorMessage('raw string')).toBeNull()
  })
})
