// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type ManagedDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { exportPostMarkdown, importPostMarkdown } from './file-exchange'
import { createPostStore } from './store'

let shared: SharedTestDatabase
let database: ManagedDatabase

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  await shared.reset()
  database = await openDatabase(shared.url)
})

afterEach(async () => {
  await database?.close()
})

afterAll(async () => {
  await shared?.close()
})

describe('Markdown 文件导入导出交换', () => {
  it('原生 Markdown 无 ID 导入幂等创建，带未知合法 UUID 原身份创建，带已有 UUID 需确认后替换', async () => {
    const store = createPostStore(database)
    const newId = randomUUID()
    const created = await importPostMarkdown(store, '# Fresh Note\n\nBody text.', newId)
    expect(created.status).toBe('success')
    expect(await importPostMarkdown(store, '# Fresh Note\n\nBody text.', newId)).toEqual(created)

    const exported = await exportPostMarkdown(store, newId)
    expect(exported.status).toBe('success')
    if (exported.status !== 'success') return
    expect(exported.filename).toBe(`${newId}.md`)
    expect(exported.source).toContain('format: "nimora-post/v2"')

    // 携带已有 ID 未确认时拦截覆盖
    const updatedSource = exported.source.replace('Body text.', 'Updated body.')
    const needConfirm = await importPostMarkdown(store, updatedSource, randomUUID())
    expect(needConfirm.status).toBe('confirm_replace')

    // 确认后更新目标并生成新版本
    const replaced = await importPostMarkdown(store, updatedSource, randomUUID(), { confirmReplace: true })
    expect(replaced.status).toBe('success')
    if (replaced.status === 'success') {
      expect(replaced.value.id).toBe(newId)
      expect(replaced.value.body).toContain('Updated body.')
    }
    expect(await store.listVersions(newId)).toHaveLength(2)

    // 携带服务器不存在的合法 UUID 直接原身份创建
    const foreignId = randomUUID()
    const foreign = await importPostMarkdown(
      store,
      `---\nid: ${foreignId}\ntitle: Migrated\n---\n\nFrom backup.`,
      randomUUID(),
    )
    expect(foreign.status).toBe('success')
    if (foreign.status === 'success') {
      expect(foreign.value.id).toBe(foreignId)
    }
  })
})
