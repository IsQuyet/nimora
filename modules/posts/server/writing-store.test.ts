// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type ManagedDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { createWritingStore } from './writing-store'
import type { WritingStore } from '../writing'

let shared: SharedTestDatabase
let database: ManagedDatabase
let writer: WritingStore

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  await shared.reset()
  database = await openDatabase(shared.url)
  writer = createWritingStore(database)
})

afterEach(async () => {
  await database?.close()
})

afterAll(async () => {
  await shared?.close()
})

describe('Push 写入与幂等回执', () => {
  it('同一 operationId 与相同载荷重试幂等返回同一结果，载荷不同则拒绝', async () => {
    const postId = randomUUID()
    const operationId = randomUUID()
    const command = {
      postId,
      operationId,
      expectedVersionId: null,
      visibility: 'public' as const,
      content: { title: 'Hello', date: '2026-06-15', category: '', tags: [], coverImage: '', body: 'Content' },
    }

    const first = await writer.push(command)
    expect(first.status).toBe('success')
    expect(await writer.push(command)).toEqual(first)

    const tampered = await writer.push({
      ...command,
      content: { ...command.content, title: 'Different' },
    })
    expect(tampered.status).toBe('invalid')

    const inspected = await writer.inspect({ postId, operationId })
    expect(inspected.status).toBe('success')
  })

  it('目标已变化时返回 conflict 并附带当前最新服务端文章', async () => {
    const postId = randomUUID()
    const created = await writer.push({
      postId,
      operationId: randomUUID(),
      expectedVersionId: null,
      content: { title: 'V1', date: null, category: '', tags: [], coverImage: '', body: 'One' },
    })
    expect(created.status).toBe('success')
    if (created.status !== 'success') return

    const conflict = await writer.push({
      postId,
      operationId: randomUUID(),
      expectedVersionId: null,
      content: { title: 'Overwrite', date: null, category: '', tags: [], coverImage: '', body: 'Two' },
    })
    expect(conflict).toEqual({ status: 'conflict', current: created.value.post })
  })
})
