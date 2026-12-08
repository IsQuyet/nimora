import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminEntry } from './admin-entry'

const mocks = vi.hoisted(() => ({
  useSession: vi.fn(),
  usePathname: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('../client', () => ({
  authClient: {
    useSession: mocks.useSession,
  },
}))
vi.mock('next/navigation', () => ({
  usePathname: mocks.usePathname,
  useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }),
}))

beforeEach(() => {
  mocks.useSession.mockReset().mockReturnValue({
    data: { session: { id: 's1' }, user: { id: 'u1', name: 'Admin' }, isAdmin: true, blocked: false },
    refetch: vi.fn(),
  })
  mocks.usePathname.mockReset().mockReturnValue('/admin')
})

describe('页头头像管理入口 AdminEntry', () => {
  it('未登录时渲染通向 /login 的按钮', () => {
    mocks.useSession.mockReturnValue({ data: null, refetch: vi.fn() })
    render(<AdminEntry />)
    expect(screen.getByRole('link', { name: 'Admin' }).getAttribute('href')).toBe('/login')
  })

  it('登录后展开头像菜单包含总览、文章、媒体与设置中心入口', () => {
    render(<AdminEntry />)
    const trigger = screen.getByRole('button', { name: 'Admin menu' })
    fireEvent.keyDown(trigger, { key: 'Enter' })

    const expectedLinks: Array<[string, string]> = [
      ['Overview', '/admin'],
      ['Posts', '/admin/posts'],
      ['New draft', '/admin/posts/new'],
      ['Import Markdown', '/admin/import'],
      ['Media & Gallery', '/admin/media'],
      ['Comments', '/admin/comments'],
      ['Settings', '/admin/settings/site'],
      ['Guide', '/admin/guide'],
    ]
    for (const [label, href] of expectedLinks) {
      const item = screen.getByRole('menuitem', { name: label })
      expect(item.getAttribute('href')).toBe(href)
    }
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeDefined()
  })

  it('普通登录成员只看到账号与退出入口，不露出任何 /admin 管理链接', () => {
    mocks.useSession.mockReturnValue({
      data: { session: { id: 's2' }, user: { id: 'u2', name: 'Reader' }, isAdmin: false, blocked: false },
      refetch: vi.fn(),
    })
    render(<AdminEntry />)
    expect(screen.queryByRole('button', { name: 'Admin menu' })).toBeNull()
    const trigger = screen.getByRole('button', { name: 'Account menu' })
    fireEvent.keyDown(trigger, { key: 'Enter' })

    expect(screen.getByText('Reader')).toBeDefined()
    expect(screen.getByText('Signed in with GitHub')).toBeDefined()
    expect(screen.queryByRole('menuitem', { name: 'Overview' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Posts' })).toBeNull()
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeDefined()
  })
})
