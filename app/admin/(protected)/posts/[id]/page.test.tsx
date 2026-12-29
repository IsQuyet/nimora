// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import EditPostPage from './page'

const readBundle = vi.hoisted(() => vi.fn())
vi.mock('@/modules/posts/server/admin', () => ({ getAdminPostBundle: readBundle }))
vi.mock('@/modules/site/server/site', () => ({ getSiteShell: async () => ({ preferences: {} }) }))
vi.mock('@/modules/posts/ui/post-editor', () => ({ PostEditor: vi.fn() }))

const id = '264efa5a-5f48-4f4d-bbc3-56021a5f6342'

describe('服务器文章编辑页面', () => {
  it('未通过权限检查时透传登录跳转', async () => {
    const denied = new Error('Redirect to sign-in')
    readBundle.mockRejectedValueOnce(denied)
    await expect(EditPostPage({ params: Promise.resolve({ id }) })).rejects.toBe(denied)
  })

  it('不存在的文章返回 notFound，不凭本机输入创建文章', async () => {
    readBundle.mockResolvedValueOnce(null)
    await expect(EditPostPage({ params: Promise.resolve({ id }) })).rejects.toMatchObject({
      digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
    })
  })
})
