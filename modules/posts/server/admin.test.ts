// @vitest-environment node
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAdminSession } from '@/modules/auth/server/auth'
import { closeDatabaseConnections } from '@/lib/server/database'
import {
  getAdminPost,
  getAdminPosts,
  getAdminVersionHistory,
  withAdminPostStore,
  withAdminWritingStore,
} from './admin'
import { createTestPost, pushTestUpdate } from '@/test/post-commands'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'

vi.mock('server-only', () => ({}))
vi.mock('@/modules/auth/server/auth', () => ({ getAdminSession: vi.fn() }))

let directory: string
let shared: SharedTestDatabase

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'nim-admin-posts-'))
  await shared.reset()
  vi.stubEnv('DATABASE_URL', shared.url)
  vi.stubEnv('DATA_DIR', directory)
  vi.mocked(getAdminSession).mockReset()
  vi.mocked(getAdminSession).mockResolvedValue({
    session: {
      id: 'session-id',
      userId: 'admin-id',
      token: 'session-token',
      expiresAt: new Date('2099-01-01'),
      createdAt: new Date('2026-11-14'),
      updatedAt: new Date('2026-11-14'),
    },
    user: {
      id: 'admin-id',
      name: 'Admin',
      email: 'admin@example.test',
      emailVerified: true,
      createdAt: new Date('2026-11-14'),
      updatedAt: new Date('2026-11-14'),
    },
  })
})

afterEach(async () => {
  await closeDatabaseConnections()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  if (directory) rmSync(directory, { recursive: true, force: true })
})

afterAll(async () => {
  await shared?.close()
})

describe('管理端文章访问', () => {
  it('未通过身份验证时返回拒绝结果，不打开文章存储或执行内容操作', async () => {
    vi.mocked(getAdminSession).mockResolvedValue(null)
    const operation = vi.fn()

    expect(await withAdminPostStore(operation)).toEqual({ authorized: false })
    expect(await withAdminWritingStore(operation)).toEqual({ authorized: false })
    expect(operation).not.toHaveBeenCalled()
    expect(existsSync(join(directory, 'pgdata'))).toBe(false)
  })

  it('未登录读取页面数据仍交给框架导航，不提前判断文章是否存在', async () => {
    vi.mocked(getAdminSession).mockResolvedValue(null)

    for (const read of [
      () => getAdminPosts(),
      () => getAdminPost('missing'),
      () => getAdminVersionHistory('missing', { versionId: 'bad' }),
    ]) {
      await expect(read()).rejects.toMatchObject({ digest: expect.stringMatching(/^NEXT_REDIRECT;/) })
    }
    expect(existsSync(join(directory, 'pgdata'))).toBe(false)
  })

  it('认证存储故障向上传播，不当作未登录', async () => {
    const error = new Error('Session storage unavailable')
    vi.mocked(getAdminSession).mockRejectedValue(error)
    const operation = vi.fn()

    await expect(withAdminPostStore(operation)).rejects.toBe(error)
    expect(operation).not.toHaveBeenCalled()
    expect(existsSync(join(directory, 'pgdata'))).toBe(false)
  })

  it('数据库无法打开时传播错误，不执行内容操作', async () => {
    vi.stubEnv('DATABASE_URL', '')
    const operation = vi.fn()

    await expect(withAdminPostStore(operation)).rejects.toThrow()
    expect(operation).not.toHaveBeenCalled()
  })

  it('经过验证后可创建私有文章并推送更新，公开接口绝不泄露私有文章', async () => {
    const first = { title: 'First title', body: 'First body paragraph.' }
    const created = await withAdminWritingStore(store =>
      createTestPost(store, first, { visibility: 'private' }),
    )
    assert.ok(created.authorized)
    const post = created.value
    expect(await getAdminPost(post.id)).toEqual(post)
    expect(await getAdminPost('missing')).toBeNull()

    const updated = await withAdminWritingStore(store =>
      pushTestUpdate(store, post, { ...first, body: 'Edited body paragraph.' }),
    )
    assert.ok(updated.authorized)
    expect(await getAdminPost(post.id)).toEqual(updated.value)
    expect(await getAdminPosts()).toEqual([
      {
        id: post.id,
        title: first.title,
        excerpt: 'Edited body paragraph.',
        date: null,
        category: '',
        tags: [],
        coverImage: '',
        visibility: 'private',
        currentVersionId: updated.value.currentVersionId,
        versionCount: 2,
        updatedAt: updated.value.updatedAt,
      },
    ])
    expect(await withAdminPostStore(store => store.getPublicPost(post.id))).toEqual({
      authorized: true,
      value: null,
    })
  })

  it('版本历史查询返回同一快照的文章、选中版本与摘要列表，并拒绝非法查询', async () => {
    const result = await withAdminWritingStore(async store => {
      const v1 = await createTestPost(store, { title: 'Initial title', body: 'Original body' })
      const v2 = await pushTestUpdate(store, v1, { title: 'Updated title', body: 'Changed body' })
      return { v1, v2 }
    })
    assert.ok(result.authorized)
    const { v1, v2 } = result.value

    const history = await getAdminVersionHistory(v1.id, {
      versionId: v1.currentVersionId,
      baseVersionId: v2.currentVersionId,
    })
    assert.ok(history)
    expect(history.post).toEqual(v2)
    expect(history.selectedVersion.id).toBe(v1.currentVersionId)
    expect(history.baseVersion?.id).toBe(v2.currentVersionId)
    expect(history.versions).toHaveLength(2)
    for (const summary of history.versions) {
      expect(summary).not.toHaveProperty('body')
    }

    for (const query of [null, { versionId: 'not-a-uuid' }, { baseVersionId: ['1'] }]) {
      expect(await getAdminVersionHistory(v1.id, query)).toBeNull()
    }
    expect(await getAdminVersionHistory('missing')).toBeNull()
  })
})
