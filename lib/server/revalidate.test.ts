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

describe('lib/server/revalidate 领域缓存失效映射', () => {
  beforeEach(() => {
    vi.mocked(revalidatePath).mockClear()
  })

  it('文章草稿写入同时刷新媒体引用页，发布后额外刷新公开页、搜索、首页编排、评论列表与站点地图', () => {
    revalidatePostMutation({ postId: 'p-1', published: false })
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([
      ['/admin'],
      ['/admin/posts'],
      ['/admin/posts/p-1'],
      ['/admin/posts/p-1/history'],
      ['/admin/media'],
    ])

    vi.mocked(revalidatePath).mockClear()
    revalidatePostMutation({ postId: 'p-1', includeImport: true })
    expect(vi.mocked(revalidatePath).mock.calls).toContainEqual(['/admin/import'])

    vi.mocked(revalidatePath).mockClear()
    revalidatePostMutation({ postId: 'p-1', published: true })
    expect(vi.mocked(revalidatePath).mock.calls).toContainEqual(['/blog/[id]', 'page'])
    expect(vi.mocked(revalidatePath).mock.calls).toContainEqual(['/search'])
    expect(vi.mocked(revalidatePath).mock.calls).toContainEqual(['/admin/settings/site'])
    expect(vi.mocked(revalidatePath).mock.calls).toContainEqual(['/admin/comments'])
    expect(vi.mocked(revalidatePath).mock.calls).toContainEqual(['/sitemap.xml'])
  })

  it('评论、用户封禁、画廊与媒体变更覆盖全部关联消费页', () => {
    revalidateCommentMutation('p-1')
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([
      ['/blog/p-1'],
      ['/admin/comments'],
      ['/admin'],
    ])

    vi.mocked(revalidatePath).mockClear()
    revalidateUserControlMutation()
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([
      ['/admin/settings/access'],
      ['/admin/comments'],
    ])

    vi.mocked(revalidatePath).mockClear()
    revalidateSystemSecurityMutation()
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([
      ['/admin/settings/system'],
      ['/admin'],
    ])

    vi.mocked(revalidatePath).mockClear()
    revalidateMediaMutation()
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([['/admin'], ['/admin/media']])

    vi.mocked(revalidatePath).mockClear()
    revalidateGalleryMutation('g-1')
    expect(vi.mocked(revalidatePath).mock.calls).toContainEqual(['/search'])
    expect(vi.mocked(revalidatePath).mock.calls).toContainEqual(['/gallery/g-1'])
  })

  it('站点全局配置通过根 layout 失效，智能体与模型配置仅失效公开与后台两套子 layout', () => {
    revalidateSiteConfigMutation()
    revalidateAgentSettingsMutation()
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([
      ['/', 'layout'],
      ['/(public)', 'layout'],
      ['/admin/(protected)', 'layout'],
    ])
  })
})
