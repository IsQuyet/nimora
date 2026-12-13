import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProtectedAdminLayout from './layout'

const mocks = vi.hoisted(() => ({
  requireAdminSession: vi.fn(),
  getSiteShell: vi.fn(),
  getPublicAgentRuntimeStatus: vi.fn(),
}))

vi.mock('@/modules/auth/server/auth', () => ({
  requireAdminSession: mocks.requireAdminSession,
}))
vi.mock('@/modules/site/server/site', () => ({
  getSiteShell: mocks.getSiteShell,
}))
vi.mock('@/modules/agent-policy/server/runtime-status', () => ({
  getPublicAgentRuntimeStatus: mocks.getPublicAgentRuntimeStatus,
}))
vi.mock('@/modules/posts/ui/writing-sessions', () => ({
  WritingSessionsProvider: ({ children }: { children: ReactNode }) => (
    <div data-testid="writing-sessions-provider">{children}</div>
  ),
}))
vi.mock('@/modules/agent/ui/site-agent-drawer', () => ({
  SiteAgentDrawer: () => <div data-testid="site-agent-drawer" />,
}))
vi.mock('@/modules/preferences/ui/preferences-menu', () => ({
  PreferencesMenu: () => <div data-testid="preferences-menu" />,
}))
vi.mock('@/modules/system/ui/admin-header', () => ({
  AdminHeader: ({
    siteTitle,
    user,
    agentSlot,
    preferencesSlot,
  }: {
    siteTitle: string
    user: { name?: string | null; image?: string | null }
    agentSlot?: ReactNode
    preferencesSlot?: ReactNode
  }) => (
    <header data-testid="admin-header" data-site-title={siteTitle} data-user-name={user.name ?? ''}>
      {agentSlot}
      {preferencesSlot}
    </header>
  ),
}))

beforeEach(() => {
  mocks.requireAdminSession.mockReset()
  mocks.getSiteShell.mockReset().mockResolvedValue({
    profileName: 'Nimora',
    preferences: { accent: { mode: 'hue', hue: 205 }, defaultLocale: 'auto' },
  })
  mocks.getPublicAgentRuntimeStatus.mockReset().mockResolvedValue({
    databaseConfigured: true,
    publicChatEnabled: false,
    publicConfigured: false,
    publicModel: null,
    publicModels: [],
  })
})

describe('ProtectedAdminLayout 物理默认拒绝后台边界', () => {
  it('未登录或非管理员时在布局层直接拦截（重定向），绝不查询站点配置或渲染后台壳', async () => {
    mocks.requireAdminSession.mockRejectedValue(new Error('NEXT_REDIRECT:/login'))

    await expect(ProtectedAdminLayout({ children: <p>Secret overview</p> })).rejects.toThrow(
      'NEXT_REDIRECT:/login',
    )
    expect(mocks.requireAdminSession).toHaveBeenCalledTimes(1)
    expect(mocks.getSiteShell).not.toHaveBeenCalled()
    expect(mocks.getPublicAgentRuntimeStatus).not.toHaveBeenCalled()
  })

  it('管理员会话校验通过后才挂载独立后台顶栏、写作会话容器与子页面', async () => {
    mocks.requireAdminSession.mockResolvedValue({
      session: { id: 's1' },
      user: { id: 'u1', name: 'Owner', image: 'https://avatars.githubusercontent.com/u/1?v=4' },
    })

    render(await ProtectedAdminLayout({ children: <p>Overview body</p> }))

    const header = screen.getByTestId('admin-header')
    expect(header.getAttribute('data-site-title')).toBe('Nimora')
    expect(header.getAttribute('data-user-name')).toBe('Owner')
    expect(screen.getByTestId('site-agent-drawer')).toBeDefined()
    expect(screen.getByTestId('preferences-menu')).toBeDefined()
    expect(screen.getByText('Overview body')).toBeDefined()
    expect(screen.getByTestId('writing-sessions-provider')).toBeDefined()
  })
})
