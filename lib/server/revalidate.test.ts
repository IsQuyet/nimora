// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { revalidatePath } from 'next/cache'
import { routes } from '@/lib/routes'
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

const calls = vi.mocked(revalidatePath)
const { admin } = routes

function expectInvalidated(...paths: string[]) {
  for (const path of paths) expect(calls).toHaveBeenCalledWith(path)
}

describe('lib/server/revalidate 领域缓存失效映射', () => {
  beforeEach(() => { calls.mockClear() })

  it('草稿刷新后台与媒体引用，发布后额外刷新公开内容和关联页面', () => {
    revalidatePostMutation({ postId: 'p-1', published: false })
    expectInvalidated(admin.home, admin.posts, admin.post('p-1'), admin.postHistory('p-1'), admin.media)
    expect(calls.mock.calls.every(([path]) => path === admin.home || path.startsWith(`${admin.home}/`))).toBe(true)

    calls.mockClear()
    revalidatePostMutation({ postId: 'p-1', includeImport: true })
    expectInvalidated(admin.import)

    calls.mockClear()
    revalidatePostMutation({ postId: 'p-1', published: true })
    expect(calls).toHaveBeenCalledWith('/blog/[id]', 'page')
    expectInvalidated(routes.search, admin.settingsSite, admin.comments, routes.sitemap)
  })

  it('评论、用户封禁、画廊与媒体变更覆盖全部关联消费页', () => {
    revalidateCommentMutation('p-1')
    expectInvalidated(routes.post('p-1'), admin.comments, admin.home)

    calls.mockClear()
    revalidateUserControlMutation()
    expectInvalidated(admin.settingsAccess, admin.comments)

    calls.mockClear()
    revalidateSystemSecurityMutation()
    expectInvalidated(admin.settingsSystem, admin.home)

    calls.mockClear()
    revalidateMediaMutation()
    expectInvalidated(admin.home, admin.media)

    calls.mockClear()
    revalidateGalleryMutation('g-1')
    expectInvalidated(routes.search, routes.galleryItem('g-1'))
  })

  it('站点配置刷新根布局，智能体配置刷新公开和后台子布局而不刷新根布局', () => {
    revalidateSiteConfigMutation()
    expect(calls).toHaveBeenCalledWith(routes.home, 'layout')

    calls.mockClear()
    revalidateAgentSettingsMutation()
    expect(calls).toHaveBeenCalledWith('/(public)', 'layout')
    expect(calls).toHaveBeenCalledWith('/admin/(protected)', 'layout')
    expect(calls).not.toHaveBeenCalledWith(routes.home, 'layout')
  })
})
