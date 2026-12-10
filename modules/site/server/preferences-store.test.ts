// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { type ManagedDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { createSitePreferencesStore } from './preferences-store'

let shared: SharedTestDatabase
let database: ManagedDatabase

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  await shared.reset()
  database = await shared.open()
})

afterEach(async () => {
  await database?.close()
})

afterAll(async () => {
  await shared?.close()
})

describe('站点偏好设置存储（site_preferences）', () => {
  it('空库返回默认值，保存与覆盖读写强类型偏好列', async () => {
    const store = createSitePreferencesStore(database)
    expect(await store.getPreferences()).toEqual({
      defaultLocale: 'auto',
      editorDiffGutter: true,
      accent: { mode: 'neutral' },
    })

    const saved = await store.savePreferences({
      defaultLocale: 'zh',
      editorDiffGutter: false,
      accent: { mode: 'hue', hue: 205 },
    })
    expect(saved).toEqual({
      defaultLocale: 'zh',
      editorDiffGutter: false,
      accent: { mode: 'hue', hue: 205 },
    })

    expect(await store.getPreferences()).toEqual(saved)

    await store.savePreferences({
      defaultLocale: 'en',
      editorDiffGutter: true,
      accent: { mode: 'neutral' },
    })
    expect(await store.getPreferences()).toEqual({
      defaultLocale: 'en',
      editorDiffGutter: true,
      accent: { mode: 'neutral' },
    })
  })
})
