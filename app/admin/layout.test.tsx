import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminLayout from './layout'

const mocks = vi.hoisted(() => ({
  getAdminSession: vi.fn(),
  usePathname: vi.fn(),
}))

vi.mock('@/modules/auth/server/auth', () => ({
  getAdminSession: mocks.getAdminSession,
}))
vi.mock('next/navigation', () => ({
  usePathname: mocks.usePathname,
}))

beforeEach(() => {
  mocks.getAdminSession.mockReset()
  mocks.usePathname.mockReset().mockReturnValue('/admin')
})

describe('AdminLayout 后台布局鉴权隔离', () => {
  it('未登录或非管理员时绝不渲染 AdminNav 顶部工作区导航栏', async () => {
    mocks.getAdminSession.mockResolvedValue(null)

    render(await AdminLayout({ children: <p>Login form</p> }))

    expect(screen.getByText('Login form')).toBeDefined()
    expect(screen.queryByRole('navigation', { name: 'Admin sections' })).toBeNull()
  })

  it('已确认管理员会话时正常渲染 AdminNav', async () => {
    mocks.getAdminSession.mockResolvedValue({ session: { id: 's1' }, user: { id: 'u1' } })

    render(await AdminLayout({ children: <p>Overview body</p> }))

    expect(screen.getByText('Overview body')).toBeDefined()
    expect(screen.getByRole('navigation', { name: 'Admin sections' })).toBeDefined()
  })
})
