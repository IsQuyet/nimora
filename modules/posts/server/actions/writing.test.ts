// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { revalidatePostMutation } from '@/lib/server/revalidate'
import { withAdmin } from '@/modules/auth/server/admin'
import { withDatabase } from '@/lib/server/database'
import { withAdminWritingStore } from '../admin'
import type { ServerPost } from '../../model'
import type { PushCommand, WritingStore } from '../../writing'
import {
  inspectPushOperationAction,
  pushPostAction,
  readPostAction,
  readPostMermaidSvgsAction,
  savePostMermaidSvgsAction,
} from './writing'

vi.mock('../admin', () => ({ withAdminWritingStore: vi.fn() }))
vi.mock('@/modules/auth/server/admin', () => ({ withAdmin: vi.fn() }))
vi.mock('@/lib/server/database', () => ({ withDatabase: vi.fn() }))
vi.mock('@/lib/server/revalidate', () => ({ revalidatePostMutation: vi.fn() }))

const content = { title: 'Title', date: '2026-06-15', body: 'Body', category: '', tags: [], coverImage: '' }
const post: ServerPost = {
  id: randomUUID(),
  visibility: 'public',
  currentVersionId: randomUUID(),
  writeGeneration: 1,
  ...content,
  createdAt: '2026-11-15T12:00:00.000Z',
  updatedAt: '2026-11-15T12:00:00.000Z',
}
const acknowledgement = { post, created: false, versionCreated: true }
const store = {
  getPost: vi.fn<WritingStore['getPost']>(),
  push: vi.fn<WritingStore['push']>(),
  inspect: vi.fn<WritingStore['inspect']>(),
}

function command(overrides: Partial<PushCommand> = {}): PushCommand {
  return {
    postId: post.id,
    expectedVersionId: post.currentVersionId,
    expectedWriteGeneration: post.writeGeneration,
    operationId: randomUUID(),
    content,
    ...overrides,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  store.push.mockResolvedValue({ status: 'success', value: acknowledgement })
  store.getPost.mockResolvedValue(post)
  store.inspect.mockResolvedValue({ status: 'success', value: acknowledgement })
  vi.mocked(withAdminWritingStore).mockImplementation(async operation => ({
    authorized: true,
    value: await operation(store),
  }))
  vi.mocked(withAdmin).mockImplementation(async operation => ({
    authorized: true,
    value: await operation(),
  }))
})

describe('显式 Push Server Actions 幂等与故障边界', () => {
  it('拒绝非法参数、空标题与非法 operationId，绝不触达存储', async () => {
    for (const input of [
      null,
      { ...command(), operationId: 'bad' },
      { ...command(), expectedVersionId: 'not-a-uuid' },
      { ...command(), content: { ...content, title: '' } },
    ]) {
      expect(await pushPostAction(input)).toMatchObject({ status: 'invalid' })
    }
    expect(store.push).not.toHaveBeenCalled()
    expect(revalidatePostMutation).not.toHaveBeenCalled()
  })

  it('公开文章 Push 刷新公开页面、私有文章仅刷新后台，冲突与故障绝不自动重试', async () => {
    expect(await pushPostAction(command())).toEqual({ status: 'success', value: acknowledgement })
    expect(revalidatePostMutation).toHaveBeenLastCalledWith({ postId: post.id, published: true })

    const privateAck = { post: { ...post, visibility: 'private' as const }, created: true, versionCreated: true }
    store.push.mockResolvedValueOnce({ status: 'success', value: privateAck })
    expect(await pushPostAction(command({ expectedVersionId: null, visibility: 'private' }))).toEqual({
      status: 'success',
      value: privateAck,
    })
    expect(revalidatePostMutation).toHaveBeenLastCalledWith({ postId: post.id, published: false })

    vi.mocked(revalidatePostMutation).mockClear()
    store.push.mockResolvedValueOnce({ status: 'conflict', current: post })
    expect(await pushPostAction(command())).toEqual({ status: 'conflict', current: post })
    expect(revalidatePostMutation).not.toHaveBeenCalled()

    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    store.push.mockImplementationOnce(() => {
      throw new Error('receipt unavailable')
    })
    expect(await pushPostAction(command())).toMatchObject({
      status: 'error',
      message: expect.stringContaining('Could not confirm'),
    })
    expect(store.inspect).not.toHaveBeenCalled()
    expect(revalidatePostMutation).not.toHaveBeenCalled()
    log.mockRestore()
  })

  it('read 与 inspect 保持纯只读，拒绝非法参数且查询故障不冒充 unconfirmed', async () => {
    expect(await readPostAction('not-a-uuid')).toEqual({ status: 'error', message: 'Invalid post ID.' })
    expect(store.getPost).not.toHaveBeenCalled()

    for (const invalidInspect of [null, {}, command(), { postId: post.id, operationId: 'bad' }]) {
      expect(await inspectPushOperationAction(invalidInspect)).toMatchObject({ status: 'invalid' })
    }
    expect(store.inspect).not.toHaveBeenCalled()

    const inspectInput = { postId: post.id, operationId: randomUUID() }
    store.inspect.mockResolvedValueOnce({ status: 'unconfirmed' })
    expect(await inspectPushOperationAction(inspectInput)).toEqual({ status: 'unconfirmed' })

    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      store.getPost.mockImplementationOnce(() => {
        throw new Error('unavailable')
      })
      expect(await readPostAction(post.id)).toMatchObject({
        status: 'error',
        message: expect.stringContaining('Could not load'),
      })

      store.inspect.mockImplementationOnce(() => {
        throw new Error('unavailable')
      })
      expect(await inspectPushOperationAction(inspectInput)).toMatchObject({
        status: 'error',
        message: expect.stringContaining('Could not check'),
      })
      expect(store.push).not.toHaveBeenCalled()
      expect(revalidatePostMutation).not.toHaveBeenCalled()
    } finally {
      log.mockRestore()
    }
  })
})

describe('Mermaid SVG Server Actions', () => {
  it('渲染结果读写失败时不向调用方泄露存储错误', async () => {
    const sentinel = 'private database error detail'
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(withDatabase).mockRejectedValue(new Error(sentinel))
    const results = await Promise.all([
      savePostMermaidSvgsAction({ postId: post.id, svgs: {} }),
      readPostMermaidSvgsAction(post.id),
    ])
    for (const result of results) {
      expect(result).toMatchObject({ status: 'error', message: expect.stringMatching(/\S/) })
      expect(JSON.stringify(result)).not.toContain(sentinel)
    }
  })
})
