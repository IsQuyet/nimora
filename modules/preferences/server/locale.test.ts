// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDatabaseConnections, openDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { getRequestLocale, getRequestLocaleContext } from './locale'
import { sitePreferences } from './schema'
import { createSitePreferencesStore } from './store'

const mockCookies = vi.hoisted(() => vi.fn())
const mockHeaders = vi.hoisted(() => vi.fn())

vi.mock('next/headers', () => ({
  cookies: mockCookies,
  headers: mockHeaders,
}))

vi.mock('react', async importOriginal => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  }
})

let shared: SharedTestDatabase
let filename: string

beforeAll(async () => {
  shared = await startSharedTestDatabase()
  filename = shared.url
})

beforeEach(async () => {
  await shared.reset()
  vi.stubEnv('DATABASE_URL', filename)
  mockCookies.mockReset()
  mockHeaders.mockReset()
})

afterEach(async () => {
  await closeDatabaseConnections()
  vi.unstubAllEnvs()
})

afterAll(async () => {
  await shared?.close()
})

describe('服务端请求语言解析（与站点默认语言同步）', () => {
  it('无参调用 getRequestLocale 时会自动读取数据库中的 site_preferences.defaultLocale，避免与 layout 语言撕裂', async () => {
    const db = await openDatabase(filename)
    try {
      await db.insert(sitePreferences).values({
        key: 'default',
        defaultLocale: 'zh',
        editorDiffGutter: true,
        accentMode: 'neutral',
        accentHue: null,
        updatedAt: '2026-12-01T00:00:00.000Z',
      })
    } finally {
      await db.close()
    }

    mockCookies.mockResolvedValue({ get: () => undefined })
    mockHeaders.mockResolvedValue(new Headers({ 'accept-language': 'en-US,en;q=0.9' }))

    expect(await getRequestLocale()).toBe('zh')
    expect(await getRequestLocaleContext()).toEqual({ locale: 'zh', preference: 'zh' })
  })

  it('显式语言 cookie 优先于站点默认语言设置', async () => {
    const db = await openDatabase(filename)
    try {
      await db.insert(sitePreferences).values({
        key: 'default',
        defaultLocale: 'zh',
        editorDiffGutter: true,
        accentMode: 'neutral',
        accentHue: null,
        updatedAt: '2026-12-01T00:00:00.000Z',
      })
    } finally {
      await db.close()
    }

    mockCookies.mockResolvedValue({ get: () => ({ value: 'en' }) })
    mockHeaders.mockResolvedValue(new Headers({ 'accept-language': 'zh-CN,zh;q=0.9' }))

    expect(await getRequestLocale()).toBe('en')
    expect(await getRequestLocaleContext()).toEqual({ locale: 'en', preference: 'en' })
  })

  it('空库返回默认偏好值，保存与覆盖读写强类型偏好列', async () => {
    const db = await openDatabase(filename)
    try {
      const store = createSitePreferencesStore(db)
      expect(await store.getPreferences()).toEqual({
        defaultLocale: 'auto',
        editorDiffGutter: true,
        diffDefaultView: 'rendered',
        diffFoldUnchanged: true,
        accent: { mode: 'neutral' },
      })

      const saved = await store.savePreferences({
        defaultLocale: 'zh',
        editorDiffGutter: false,
        diffDefaultView: 'source',
        diffFoldUnchanged: false,
        accent: { mode: 'hue', hue: 205 },
      })
      expect(saved).toEqual({
        defaultLocale: 'zh',
        editorDiffGutter: false,
        diffDefaultView: 'source',
        diffFoldUnchanged: false,
        accent: { mode: 'hue', hue: 205 },
      })
      expect(await store.getPreferences()).toEqual(saved)

      await store.savePreferences({
        defaultLocale: 'en',
        editorDiffGutter: true,
        diffDefaultView: 'rendered',
        diffFoldUnchanged: true,
        accent: { mode: 'neutral' },
      })
      expect(await store.getPreferences()).toEqual({
        defaultLocale: 'en',
        editorDiffGutter: true,
        diffDefaultView: 'rendered',
        diffFoldUnchanged: true,
        accent: { mode: 'neutral' },
      })
    } finally {
      await db.close()
    }
  })
})
