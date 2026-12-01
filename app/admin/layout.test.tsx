import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminLayout from './layout'

const mocks = vi.hoisted(() => ({
  getAdminSession: vi.fn(),
}))

vi.mock('@/modules/auth/server/auth', () => ({
  getAdminSession: mocks.getAdminSession,
}))
vi.mock('@/modules/posts/ui/writing-sessions', () => ({
  WritingSessionsProvider: ({ children }: { children: ReactNode }) => (
    <div data-testid="writing-sessions-provider">{children}</div>
  ),
}))

beforeEach(() => {
  mocks.getAdminSession.mockReset()
})

describe('AdminLayout 后台布局鉴权隔离', () => {
  it('未登录或非管理员时不挂载后台工作区会话容器', async () => {
    mocks.getAdminSession.mockResolvedValue(null)

    render(await AdminLayout({ children: <p>Login form</p> }))

    expect(screen.getByText('Login form')).toBeDefined()
    expect(screen.queryByTestId('writing-sessions-provider')).toBeNull()
  })

  it('已确认管理员会话时挂载后台工作区会话容器', async () => {
    mocks.getAdminSession.mockResolvedValue({ session: { id: 's1' }, user: { id: 'u1' } })

    render(await AdminLayout({ children: <p>Overview body</p> }))

    expect(screen.getByText('Overview body')).toBeDefined()
    expect(screen.getByTestId('writing-sessions-provider')).toBeDefined()
  })
})
