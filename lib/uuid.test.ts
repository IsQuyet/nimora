import { afterEach, describe, expect, it, vi } from 'vitest'
import { createUuid } from './uuid'

const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('createUuid 跨环境 UUID v4 生成', () => {
  it('安全上下文可用时优先使用 crypto.randomUUID', () => {
    const spy = vi.fn(() => '12345678-1234-4123-8123-123456789abc')
    vi.stubGlobal('crypto', { randomUUID: spy, getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto) })

    expect(createUuid()).toBe('12345678-1234-4123-8123-123456789abc')
    expect(spy).toHaveBeenCalledOnce()
  })

  it('非安全上下文（局域网 HTTP 缺少 crypto.randomUUID）时通过 getRandomValues 生成合法 UUID v4', () => {
    const originalGetRandomValues = globalThis.crypto.getRandomValues.bind(globalThis.crypto)
    const getRandomValuesSpy = vi.fn((arr: Uint8Array) => originalGetRandomValues(arr))
    vi.stubGlobal('crypto', { getRandomValues: getRandomValuesSpy })

    const first = createUuid()
    const second = createUuid()

    expect(getRandomValuesSpy).toHaveBeenCalledTimes(2)
    expect(first).toMatch(UUID_V4_PATTERN)
    expect(second).toMatch(UUID_V4_PATTERN)
    expect(first).not.toBe(second)
  })

  it('无 Web Crypto 对象时仍可兜底生成合法 UUID v4', () => {
    vi.stubGlobal('crypto', undefined)

    const id = createUuid()
    expect(id).toMatch(UUID_V4_PATTERN)
  })
})
