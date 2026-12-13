import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminHeader } from './admin-header'

const mocks = vi.hoisted(() => ({
  usePathname: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  refetch: vi.fn(),
  signOut: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: mocks.usePathname,
  useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }),
}))
vi.mock('@/modules/auth/client', () => ({
  authClient: {
    useSession: () => ({ data: null, refetch: mocks.refetch }),
  },
}))
vi.mock('@/modules/auth/ui/sign-out', () => ({
  signOut: mocks.signOut,
}))

beforeEach(() => {
  mocks.usePathname.mockReset().mockReturnValue('/admin/settings/agent')
  mocks.replace.mockReset()
  mocks.refresh.mockReset()
  mocks.refetch.mockReset().mockResolvedValue(undefined)
  mocks.signOut.mockReset().mockResolvedValue(true)
})

describe('独立后台导航顶栏 AdminHeader', () => {
  it('渲染 5 个后台一级导航项并准确高亮当前路径所属栏目', () => {
    render(
      <AdminHeader
        siteTitle="Nimora"
        user={{ name: 'Owner', image: 'https://avatars.githubusercontent.com/u/1?v=4' }}
      />,
    )

    const nav = screen.getByRole('navigation', { name: 'Admin navigation' })
    const expected: Array<[string, string, boolean]> = [
      ['Overview', '/admin', false],
      ['Posts', '/admin/posts', false],
      ['Media & Gallery', '/admin/media', false],
      ['Comments', '/admin/comments', false],
      ['Settings', '/admin/settings/site', true],
    ]

    for (const [label, href, active] of expected) {
      const link = nav.querySelector(`a[href="${href}"]`)
      expect(link?.textContent).toBe(label)
      expect(link?.getAttribute('aria-current')).toBe(active ? 'page' : null)
    }

    expect(screen.getByRole('link', { name: 'View site' }).getAttribute('href')).toBe('/')
  })

  it('管理员头像菜单展示真实 GitHub 头像、身份与二级快捷入口', () => {
    render(
      <AdminHeader
        siteTitle="Nimora"
        user={{ name: 'Owner', image: 'https://avatars.githubusercontent.com/u/1?v=4' }}
      />,
    )

    const trigger = screen.getByRole('button', { name: 'Admin menu' })
    expect(trigger.querySelector('img')?.getAttribute('src')).toBe(
      'https://avatars.githubusercontent.com/u/1?v=4',
    )

    fireEvent.keyDown(trigger, { key: 'Enter' })

    expect(screen.getByText('Owner')).toBeDefined()
    expect(screen.getByText('Site administrator')).toBeDefined()
    expect(screen.getByRole('menuitem', { name: 'New draft' }).getAttribute('href')).toBe(
      '/admin/posts/new',
    )
    expect(screen.getByRole('menuitem', { name: 'Import Markdown' }).getAttribute('href')).toBe(
      '/admin/import',
    )
    expect(screen.getByRole('menuitem', { name: 'Guide' }).getAttribute('href')).toBe(
      '/admin/guide',
    )
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeDefined()
  })
})
