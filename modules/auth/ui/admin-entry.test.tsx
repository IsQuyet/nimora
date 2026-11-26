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
    data: { session: { id: 's1' }, user: { id: 'u1' } },
    refetch: vi.fn(),
  })
  mocks.usePathname.mockReset().mockReturnValue('/admin')
})

describe('页头头像管理入口 AdminEntry', () => {
  it('未登录时渲染通向 /admin 的按钮', () => {
    mocks.useSession.mockReturnValue({ data: null, refetch: vi.fn() })
    render(<AdminEntry />)
    expect(screen.getByRole('link', { name: 'Admin' }).getAttribute('href')).toBe('/admin')
  })

  it('登录后展开头像菜单包含写作、Agent、站点设置与退出等全部入口', () => {
    render(<AdminEntry />)
    const trigger = screen.getByRole('button', { name: 'Admin menu' })
    fireEvent.keyDown(trigger, { key: 'Enter' })

    const expectedLinks: Array<[string, string]> = [
      ['Content', '/admin'],
      ['New draft', '/admin/posts/new'],
      ['Import Markdown', '/admin/import'],
      ['Agent assistant', '/admin/agent'],
      ['Gallery', '/admin/gallery'],
      ['Media', '/admin/media'],
      ['Homepage', '/admin/home'],
      ['Site settings', '/admin/site'],
    ]
    for (const [label, href] of expectedLinks) {
      const item = screen.getByRole('menuitem', { name: label })
      expect(item.getAttribute('href')).toBe(href)
    }
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeDefined()
  })
})
