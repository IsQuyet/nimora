// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { type ManagedDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { parseSiteConfigBundle, serializeSiteConfigBundle } from '../site-model'
import { createSiteStore } from './site-store'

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

describe('站点配置与条目存储', () => {
  it('空库返回中立默认值，保存与 JSON 导出导入后完整读写并保持条目顺序', async () => {
    const store = createSiteStore(database)
    const initial = await store.getConfig()
    expect(initial.site.name).toBe('Nimora')
    expect(initial.projects).toEqual([])
    expect(initial.workExperience).toEqual([])

    await store.saveConfig({
      site: {
        name: 'Quyet Studio',
        description: 'Notes and software.',
        editorDiffGutter: false,
        accent: { mode: 'hue', hue: 205 },
      },
      profile: {
        name: 'Quyet',
        role: 'Engineer',
        description: 'Building calm tools.',
        email: 'hi@example.com',
        socialLinks: [{ label: 'GitHub', link: 'https://github.com/IsQuyet/nimora' }],
      },
      projects: [
        { id: 'proj-b', name: 'Beta', description: 'Second', link: '/blog', video: '' },
        { id: 'proj-a', name: 'Alpha', description: 'First', link: 'https://example.com', video: '' },
      ],
      workExperience: [
        { id: 'exp-1', company: 'Lab', title: 'Builder', start: '2024', end: 'Present', link: 'https://example.com' },
      ],
    })

    const saved = await store.getConfig()
    expect(saved.site.name).toBe('Quyet Studio')
    expect(saved.site.editorDiffGutter).toBe(false)
    expect(saved.site.accent).toEqual({ mode: 'hue', hue: 205 })
    expect(saved.profile.socialLinks).toHaveLength(1)
    expect(saved.projects.map(item => item.id)).toEqual(['proj-b', 'proj-a'])
    expect(saved.workExperience.map(item => item.id)).toEqual(['exp-1'])

    const exported = serializeSiteConfigBundle(saved)
    const reparsed = parseSiteConfigBundle(exported)
    expect(reparsed.status).toBe('success')
    if (reparsed.status === 'success') {
      expect(reparsed.value).toEqual(saved)
    }
  })
})
