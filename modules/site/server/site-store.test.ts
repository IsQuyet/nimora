// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { initializeDatabase, openDatabase, type ManagedDatabase } from '@/lib/server/database'
import { parseSiteConfigBundle, serializeSiteConfigBundle } from '../site-model'
import { createSiteStore } from './site-store'

let directory: string
let database: ManagedDatabase

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'nim-site-store-'))
  const target = join(directory, 'pgdata')
  await initializeDatabase(target)
  database = await openDatabase(target)
})

afterEach(async () => {
  await database?.close()
  if (directory) rmSync(directory, { recursive: true, force: true })
})

describe('站点配置与条目存储', () => {
  it('空库返回中立默认值，保存与 JSON 导出导入后完整读写并保持条目顺序', async () => {
    const store = createSiteStore(database)
    const initial = await store.getConfig()
    expect(initial.site.name).toBe('Nimora')
    expect(initial.projects).toEqual([])
    expect(initial.workExperience).toEqual([])

    await store.saveConfig({
      site: { name: 'Quyet Studio', description: 'Notes and software.' },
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
