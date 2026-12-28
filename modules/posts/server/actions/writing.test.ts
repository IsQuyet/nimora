// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { revalidatePostMutation } from '@/lib/server/revalidate'
import { withAdmin } from '@/modules/auth/server/admin'
import { withDatabase } from '@/lib/server/database'
import { withAdminWritingStore } from '../admin'
import type { DraftPost } from '../../model'
import type { WritingCommand, WritingStore } from '../../writing'
import {
  inspectDraftOperationAction,
  readDraftAction,
  readPostMermaidSvgsAction,
  savePostMermaidSvgsAction,
  writeDraftAction,
} from './writing'

vi.mock('../admin', () => ({ withAdminWritingStore: vi.fn() }))
vi.mock('@/modules/auth/server/admin', () => ({ withAdmin: vi.fn() }))
vi.mock('@/lib/server/database', () => ({ withDatabase: vi.fn() }))
vi.mock('@/lib/server/revalidate', () => ({ revalidatePostMutation: vi.fn() }))

const content = { title: 'Title', description: '', body: 'Body', category: '', tags: [], coverImage: '', customPublishedAt: null }
const draft: DraftPost = {
  id: randomUUID(), revisionId: 1,
  ...content, createdAt: '2026-11-15T12:00:00.000Z', updatedAt: '2026-11-15T12:00:00.000Z',
}
const acknowledgement = { draft, publication: null }
const store = {
  getDraft: vi.fn<WritingStore['getDraft']>(),
  write: vi.fn<WritingStore['write']>(),
  inspect: vi.fn<WritingStore['inspect']>(),
}

function command(intent: WritingCommand['intent'] = 'save'): WritingCommand {
  return { postId: draft.id, expectedRevisionId: draft.revisionId, operationId: randomUUID(), content, intent }
}

beforeEach(() => {
  vi.resetAllMocks()
  store.write.mockResolvedValue({ status: 'success', value: acknowledgement })
  store.getDraft.mockResolvedValue(draft)
  store.inspect.mockResolvedValue({ status: 'success', value: acknowledgement })
  vi.mocked(withAdminWritingStore).mockImplementation(async operation => ({ authorized: true, value: await operation(store) }))
  vi.mocked(withAdmin).mockImplementation(async operation => ({
    authorized: true,
    value: await operation(),
  }))
})

describe('明确草稿 Server Actions 幂等与故障边界', () => {
  it('拒绝非法或自动写入命令、空标题与缺失修订基线，绝不触达存储', async () => {
    for (const input of [
      null,
      { ...command(), intent: 'autosave' },
      { ...command(), operationId: 'bad' },
      { ...command(), expectedRevisionId: undefined },
      ...(['save', 'publish'] as const).map(intent => ({ ...command(intent), content: { ...content, title: '' } })),
    ]) {
      expect(await writeDraftAction(input)).toMatchObject({ status: 'invalid' })
    }
    expect(store.write).not.toHaveBeenCalled()
    expect(revalidatePostMutation).not.toHaveBeenCalled()
  })

  it('save 仅刷新私有页面、publish 刷新公开页面，冲突与普通写入故障绝不自动重试或刷新', async () => {
    expect(await writeDraftAction(command('save'))).toEqual({ status: 'success', value: acknowledgement })
    expect(revalidatePostMutation).toHaveBeenLastCalledWith({ postId: draft.id, published: false })

    expect(await writeDraftAction(command('publish'))).toEqual({ status: 'success', value: acknowledgement })
    expect(revalidatePostMutation).toHaveBeenLastCalledWith({ postId: draft.id, published: true })

    vi.mocked(revalidatePostMutation).mockClear()
    store.write.mockResolvedValueOnce({ status: 'conflict', current: draft })
    expect(await writeDraftAction(command())).toEqual({ status: 'conflict', current: draft })
    expect(revalidatePostMutation).not.toHaveBeenCalled()

    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    store.write.mockImplementationOnce(() => { throw new Error('receipt unavailable') })
    expect(await writeDraftAction(command())).toMatchObject({ status: 'error', message: expect.stringContaining('Could not confirm') })
    expect(store.inspect).not.toHaveBeenCalled()
    expect(revalidatePostMutation).not.toHaveBeenCalled()
    log.mockRestore()
  })

  it('read 与 inspect 保持纯只读，拒绝非法参数且查询故障绝不冒充 unconfirmed', async () => {
    expect(await readDraftAction('not-a-uuid')).toEqual({ status: 'error', message: 'Invalid post ID.' })
    expect(store.getDraft).not.toHaveBeenCalled()

    for (const invalidInspect of [null, {}, command(), { postId: draft.id, operationId: 'bad' }]) {
      expect(await inspectDraftOperationAction(invalidInspect)).toMatchObject({ status: 'invalid' })
    }
    expect(store.inspect).not.toHaveBeenCalled()

    const inspectInput = { postId: draft.id, operationId: randomUUID() }
    store.inspect.mockResolvedValueOnce({ status: 'unconfirmed' })
    expect(await inspectDraftOperationAction(inspectInput)).toEqual({ status: 'unconfirmed' })

    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      store.getDraft.mockImplementationOnce(() => { throw new Error('unavailable') })
      expect(await readDraftAction(draft.id))
        .toMatchObject({ status: 'error', message: expect.stringContaining('Could not check') })

      store.inspect.mockImplementationOnce(() => { throw new Error('unavailable') })
      expect(await inspectDraftOperationAction(inspectInput))
        .toMatchObject({ status: 'error', message: expect.stringContaining('Could not check') })
      expect(store.write).not.toHaveBeenCalled()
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
      savePostMermaidSvgsAction({ postId: draft.id, svgs: {} }),
      readPostMermaidSvgsAction(draft.id),
    ])
    for (const result of results) {
      expect(result).toMatchObject({ status: 'error', message: expect.stringMatching(/\S/) })
      expect(JSON.stringify(result)).not.toContain(sentinel)
    }
  })
})
