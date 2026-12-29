import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import NewPostPage from './page'

const mocks = vi.hoisted(() => ({
  requireAdminSession: vi.fn(),
  getAdminPost: vi.fn(),
  getSiteShell: vi.fn(),
  editor: vi.fn(),
}))
vi.mock('@/modules/auth/server/auth', () => ({ requireAdminSession: mocks.requireAdminSession }))
vi.mock('@/modules/posts/server/admin', () => ({ getAdminPost: mocks.getAdminPost }))
vi.mock('@/modules/site/server/site', () => ({ getSiteShell: mocks.getSiteShell }))
vi.mock('@/modules/posts/ui/post-editor', () => ({ PostEditor: mocks.editor }))
const id = '264efa5a-5f48-4f4d-bbc3-56021a5f6342'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAdminSession.mockResolvedValue({})
  mocks.getAdminPost.mockResolvedValue(null)
  mocks.getSiteShell.mockResolvedValue({ preferences: {} })
  mocks.editor.mockReturnValue(null)
})

describe('新稿入口身份', () => {
  it('显式身份跨 RSC 请求稳定，已有服务器文章完整传入', async () => {
    const initial = {
      id,
      visibility: 'private',
      currentVersionId: '11111111-1111-4111-8111-111111111111',
      writeGeneration: 1,
      title: 'Saved title',
      date: null,
      category: '',
      tags: [],
      coverImage: '',
      body: 'Saved body',
      createdAt: '2026-11-15T00:00:00Z',
      updatedAt: '2026-11-15T00:00:00Z',
    }
    mocks.getAdminPost.mockImplementation(async key => (key === id ? initial : null))
    render(await NewPostPage({ searchParams: Promise.resolve({ draft: id }) }))
    expect(mocks.editor.mock.calls[0][0]).toMatchObject({ postId: id, initial })
  })

  it.each(['invalid', ['one', 'two']])('非法身份不静默换成另一篇新稿：%j', async draft => {
    await expect(NewPostPage({ searchParams: Promise.resolve({ draft }) })).rejects.toMatchObject({
      digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
    })
    expect(mocks.getAdminPost).not.toHaveBeenCalled()
  })

  it('鉴权先于读取显式身份', async () => {
    const denied = new Error('Unauthorized')
    mocks.requireAdminSession.mockRejectedValue(denied)
    const read = vi.fn(() => id)
    await expect(
      NewPostPage({
        searchParams: Promise.resolve({
          get draft() {
            return read()
          },
        }),
      }),
    ).rejects.toBe(denied)
    expect(read).not.toHaveBeenCalled()
    expect(mocks.getAdminPost).not.toHaveBeenCalled()
  })
})
