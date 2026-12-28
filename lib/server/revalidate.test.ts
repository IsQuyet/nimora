// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { revalidatePath } from 'next/cache'
import {
  revalidateAgentSettingsMutation,
  revalidateCommentMutation,
  revalidateGalleryMutation,
  revalidateMediaMutation,
  revalidatePostMutation,
  revalidateSiteConfigMutation,
  revalidateSystemSecurityMutation,
  revalidateUserControlMutation,
} from './revalidate'

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

// 调用顺序和其他消费者不属于失效契约，只有明确限制范围时才比较完整集合。
const calls = vi.mocked(revalidatePath)

function expectInvalidated(...paths: string[]) {
  for (const path of paths) expect(calls).toHaveBeenCalledWith(path)
}

describe('lib/server/revalidate 领域缓存失效映射', () => {
  beforeEach(() => { calls.mockClear() })

  it('草稿刷新后台与媒体引用，发布后额外刷新公开内容和关联页面', () => {
    revalidatePostMutation({ postId: 'p-1', published: false })
    expectInvalidated('/admin', '/admin/posts', '/admin/posts/p-1', '/admin/posts/p-1/history', '/admin/media')
    expect(calls.mock.calls.every(([path]) => path.startsWith('/admin'))).toBe(true)
    expect(calls).not.toHaveBeenCalledWith('/admin/import')

    calls.mockClear()
    revalidatePostMutation({ postId: 'p-1', includeImport: true })
    expectInvalidated('/admin/import')

    calls.mockClear()
    revalidatePostMutation({ postId: 'p-1', published: true })
    expect(calls).toHaveBeenCalledWith('/blog/[id]', 'page')
    expectInvalidated('/', '/blog', '/blog/p-1', '/search', '/admin/settings/site', '/admin/comments', '/sitemap.xml')
  })

  it('评论、用户封禁、画廊与媒体变更覆盖全部关联消费页', () => {
    revalidateCommentMutation('p-1')
    expectInvalidated('/blog/p-1', '/admin/comments', '/admin')

    calls.mockClear()
    revalidateUserControlMutation()
    expectInvalidated('/admin/settings/access', '/admin/comments')

    calls.mockClear()
    revalidateSystemSecurityMutation()
    expectInvalidated('/admin/settings/system', '/admin')

    calls.mockClear()
    revalidateMediaMutation()
    expectInvalidated('/admin', '/admin/media')

    calls.mockClear()
    revalidateGalleryMutation('g-1')
    expectInvalidated('/search', '/gallery/g-1')
  })

  it('站点配置刷新根布局，智能体配置仅刷新公开和后台子布局', () => {
    revalidateSiteConfigMutation()
    expect(calls).toHaveBeenCalledWith('/', 'layout')

    calls.mockClear()
    revalidateAgentSettingsMutation()
    expect(new Set(calls.mock.calls)).toEqual(new Set([
      ['/(public)', 'layout'],
      ['/admin/(protected)', 'layout'],
    ]))
  })
})
