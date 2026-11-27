import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminNav } from './admin-nav'

const mockPathname = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', () => ({
  usePathname: mockPathname,
}))

beforeEach(() => {
  mockPathname.mockReset()
})

describe('后台统一子导航 AdminNav', () => {
  it('在顶层后台页面展示全部板块并高亮当前栏目', () => {
    mockPathname.mockReturnValue('/admin/settings/agent')
    render(<AdminNav />)

    const nav = screen.getByRole('navigation', { name: 'Admin sections' })
    expect(nav).toBeDefined()
    expect(screen.getByRole('link', { name: 'Settings' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Posts' }).getAttribute('href')).toBe('/admin/posts')
    expect(screen.getByRole('link', { name: 'Overview' }).getAttribute('aria-current')).toBeNull()
  })

  it('在登录页和文章编辑页隐藏，保持聚焦工作区克制', () => {
    mockPathname.mockReturnValue('/admin/login')
    const { container, rerender } = render(<AdminNav />)
    expect(container.firstChild).toBeNull()

    mockPathname.mockReturnValue('/admin/posts/123')
    rerender(<AdminNav />)
    expect(container.firstChild).toBeNull()
  })
})
