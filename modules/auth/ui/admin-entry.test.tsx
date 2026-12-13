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
    data: {
      session: { id: 's1' },
      user: { id: 'u1', name: 'Owner', image: 'https://avatars.githubusercontent.com/u/1?v=4' },
      isAdmin: true,
      blocked: false,
    },
    refetch: vi.fn(),
  })
  mocks.usePathname.mockReset().mockReturnValue('/')
})

describe('公开页头账号入口 AdminEntry', () => {
  it('未登录时渲染通向 /login 的按钮', () => {
    mocks.useSession.mockReturnValue({ data: null, refetch: vi.fn() })
    render(<AdminEntry />)
    expect(screen.getByRole('link', { name: 'Admin' }).getAttribute('href')).toBe('/login')
  })

  it('管理员在前台展示真实 GitHub 头像并只提供轻量后台切换入口（不塞入全套后台菜单）', () => {
    render(<AdminEntry />)
    const trigger = screen.getByRole('button', { name: 'Admin menu' })
    const avatarImg = trigger.querySelector('img')
    expect(avatarImg?.getAttribute('src')).toBe('https://avatars.githubusercontent.com/u/1?v=4')

    fireEvent.keyDown(trigger, { key: 'Enter' })

    expect(screen.getByText('Owner')).toBeDefined()
    expect(screen.getByText('Site administrator')).toBeDefined()
    expect(screen.getByRole('menuitem', { name: 'Admin dashboard' }).getAttribute('href')).toBe(
      '/admin',
    )
    expect(screen.getByRole('menuitem', { name: 'New draft' }).getAttribute('href')).toBe(
      '/admin/posts/new',
    )
    expect(screen.queryByRole('menuitem', { name: 'Settings' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Media & Gallery' })).toBeNull()
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeDefined()
  })

  it('普通登录成员展示真实头像、昵称与退出入口，不露出任何 /admin 链接', () => {
    mocks.useSession.mockReturnValue({
      data: {
        session: { id: 's2' },
        user: { id: 'u2', name: 'Reader', image: 'https://avatars.githubusercontent.com/u/2?v=4' },
        isAdmin: false,
        blocked: false,
      },
      refetch: vi.fn(),
    })
    render(<AdminEntry />)
    expect(screen.queryByRole('button', { name: 'Admin menu' })).toBeNull()
    const trigger = screen.getByRole('button', { name: 'Account menu' })
    expect(trigger.querySelector('img')?.getAttribute('src')).toBe(
      'https://avatars.githubusercontent.com/u/2?v=4',
    )

    fireEvent.keyDown(trigger, { key: 'Enter' })

    expect(screen.getByText('Reader')).toBeDefined()
    expect(screen.getByText('Signed in with GitHub')).toBeDefined()
    expect(screen.queryByRole('menuitem', { name: 'Admin dashboard' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'New draft' })).toBeNull()
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeDefined()
  })
})
