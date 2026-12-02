import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProtectedAdminLayout from './layout'

const mocks = vi.hoisted(() => ({
  requireAdminSession: vi.fn(),
}))

vi.mock('@/modules/auth/server/auth', () => ({
  requireAdminSession: mocks.requireAdminSession,
}))
vi.mock('@/modules/posts/ui/writing-sessions', () => ({
  WritingSessionsProvider: ({ children }: { children: ReactNode }) => (
    <div data-testid="writing-sessions-provider">{children}</div>
  ),
}))

beforeEach(() => {
  mocks.requireAdminSession.mockReset()
})

describe('ProtectedAdminLayout 物理默认拒绝后台边界', () => {
  it('未登录或非管理员时在布局层直接拦截（重定向），绝不渲染后台子页或写作会话容器', async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error('NEXT_REDIRECT:/admin/login'))

    await expect(ProtectedAdminLayout({ children: <p>Secret overview</p> })).rejects.toThrow(
      'NEXT_REDIRECT:/admin/login',
    )
    expect(mocks.requireAdminSession).toHaveBeenCalledTimes(1)
  })

  it('管理员会话校验通过后才挂载后台工作区会话容器与子页面', async () => {
    mocks.requireAdminSession.mockResolvedValue({ session: { id: 's1' }, user: { id: 'u1' } })

    render(await ProtectedAdminLayout({ children: <p>Overview body</p> }))

    expect(screen.getByText('Overview body')).toBeDefined()
    expect(screen.getByTestId('writing-sessions-provider')).toBeDefined()
  })
})
