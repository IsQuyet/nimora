// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseMarkdownFile } from '@/modules/posts/server/file-format'
import { GET } from './route'

const mocks = vi.hoisted(() => ({
  withAdminPostStore: vi.fn(),
  getPost: vi.fn(),
}))
vi.mock('@/modules/posts/server/admin', () => ({ withAdminPostStore: mocks.withAdminPostStore }))

const id = '264efa5a-5f48-4f4d-bbc3-56021a5f6342'
const post = {
  id,
  visibility: 'public' as const,
  currentVersionId: '11111111-1111-4111-8111-111111111111',
  writeGeneration: 1,
  title: '已保存文章',
  date: '2026-06-15',
  category: 'Notes',
  tags: ['demo'],
  coverImage: '',
  body: '    原始正文\n\nLast line  \n',
  createdAt: '2026-11-15T00:00:00Z',
  updatedAt: '2026-11-15T01:00:00Z',
  accessToken: 'not-to-be-exported',
}

function request() {
  return new Request(`https://example.test/admin/posts/${id}/export`)
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset()
  mocks.withAdminPostStore.mockImplementation(async operation => ({
    authorized: true,
    value: await operation({ getPost: mocks.getPost }),
  }))
  mocks.getPost.mockImplementation(async key => (key === id ? post : null))
})

describe('文章 Markdown 导出入口', () => {
  it('独立鉴权，未登录即 401 且不读取参数或文章', async () => {
    mocks.withAdminPostStore.mockResolvedValue({ authorized: false })
    const readId = vi.fn(() => id)
    const params = Promise.resolve({
      get id() {
        return readId()
      },
    })
    const response = await GET(request(), { params })
    expect(response.status).toBe(401)
    expect(readId).not.toHaveBeenCalled()
    expect(mocks.getPost).not.toHaveBeenCalled()
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  })

  it('导出可往返导入的 nimora-post/v2 UTF-8 附件且不缓存、不泄露额外字段', async () => {
    const response = await GET(request(), { params: Promise.resolve({ id }) })
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8')
    expect(response.headers.get('Content-Disposition')).toBe(`attachment; filename="${id}.md"`)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')

    const source = new TextDecoder('utf-8', { fatal: true }).decode(await response.arrayBuffer())
    expect(source).not.toContain(post.accessToken)
    expect(parseMarkdownFile(source)).toEqual({
      success: true,
      data: {
        id,
        title: post.title,
        date: post.date,
        category: post.category,
        tags: post.tags,
        coverImage: '',
        body: post.body,
      },
    })
  })

  it('文章缺失返回 404，不符合文件契约返回 422', async () => {
    mocks.getPost.mockResolvedValueOnce(null)
    const missing = await GET(request(), { params: Promise.resolve({ id }) })
    expect(missing.status).toBe(404)
    expect(missing.headers.get('Content-Disposition')).toBeNull()

    for (const invalid of [{ ...post, id: 'not-a-uuid' }, { ...post, title: '  ' }]) {
      mocks.getPost.mockResolvedValueOnce(invalid)
      const response = await GET(request(), { params: Promise.resolve({ id }) })
      expect(response.status).toBe(422)
      expect(response.headers.get('Content-Disposition')).toBeNull()
    }
  })

  it.each(['connection', 'query'])('%s存储故障返回 500 并记录原始错误，不泄露内部异常', async kind => {
    const error = new Error('Private SQL detail')
    if (kind === 'connection') mocks.withAdminPostStore.mockRejectedValue(error)
    else mocks.getPost.mockImplementation(() => { throw error })
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const response = await GET(request(), { params: Promise.resolve({ id }) })
    expect(response.status).toBe(500)
    const message = await response.text()
    expect(message.trim()).not.toBe('')
    expect(message).not.toContain(error.message)
    expect(log).toHaveBeenCalledWith(expect.any(String), error)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  })

  it('Next 控制流不被错误响应吞掉', async () => {
    const navigation = await vi.importActual<typeof import('next/navigation')>('next/navigation')
    let signal: unknown
    try {
      navigation.redirect('/login')
    } catch (error) {
      signal = error
    }
    mocks.withAdminPostStore.mockRejectedValue(signal)
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(GET(request(), { params: Promise.resolve({ id }) })).rejects.toBe(signal)
    expect(log).not.toHaveBeenCalled()
  })
})
