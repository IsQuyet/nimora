// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import EditDraftPage from './page'

const readDraft = vi.hoisted(() => vi.fn())
vi.mock('@/modules/posts/server/admin', () => ({ getAdminDraftWithPublished: readDraft }))
vi.mock('@/modules/site/server/site', () => ({ getSiteShell: async () => ({ preferences: {} }) }))
vi.mock('@/modules/posts/ui/post-editor', () => ({ PostEditor: vi.fn() }))

const id = '264efa5a-5f48-4f4d-bbc3-56021a5f6342'

describe('明确保存的草稿编辑页面', () => {
  it('未通过权限检查时透传登录跳转', async () => {
    const denied = new Error('Redirect to sign-in')
    readDraft.mockRejectedValueOnce(denied)
    await expect(EditDraftPage({ params: Promise.resolve({ id }) })).rejects.toBe(denied)
  })

  it('不存在的草稿返回 notFound，不凭本机输入创建文章', async () => {
    readDraft.mockResolvedValueOnce(null)
    await expect(EditDraftPage({ params: Promise.resolve({ id }) })).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })
  })
})
