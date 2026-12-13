import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminSettingsAccessPage from './page'

const refreshMock = vi.hoisted(() => vi.fn())
const getAdminAccessControlPageData = vi.hoisted(() => vi.fn())
const setUserControlStatusAction = vi.hoisted(() => vi.fn())
const blockIpAction = vi.hoisted(() => vi.fn())
const unblockIpAction = vi.hoisted(() => vi.fn())
const saveClientIpProxySettingsAction = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ replace: vi.fn(), refresh: refreshMock }),
}))
vi.mock('@/modules/access/server/access', () => ({ getAdminAccessControlPageData }))
vi.mock('@/modules/access/server/actions/access', () => ({
  setUserControlStatusAction,
  blockIpAction,
  unblockIpAction,
  saveClientIpProxySettingsAction,
}))

beforeEach(() => {
  refreshMock.mockReset()
  getAdminAccessControlPageData.mockReset().mockResolvedValue({
    users: [
      {
        id: 'user-1',
        name: 'Owner',
        image: null,
        githubAccountId: '123456',
        isAdmin: true,
        status: 'active',
        note: '',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'user-2',
        name: 'Alice',
        image: null,
        githubAccountId: '456789',
        isAdmin: false,
        status: 'active',
        note: '',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    topPublicIps: [
      {
        clientIp: '203.0.113.10',
        requestCount: 42,
        tokenCount: 1500,
        lastSeenAt: '2026-12-01T00:00:00.000Z',
        blocked: false,
      },
    ],
    blockedIps: [],
    proxySettings: { mode: 'off', customHeader: '', updatedAt: '' },
    platformManagedIp: false,
  })
  setUserControlStatusAction.mockReset().mockResolvedValue({
    status: 'success',
    user: {
      id: 'user-2',
      name: 'Alice',
      image: null,
      githubAccountId: '456789',
      isAdmin: false,
      status: 'blocked',
      note: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    },
  })
  blockIpAction.mockReset().mockResolvedValue({
    status: 'success',
    message: 'Blocked',
    data: {
      users: [],
      topPublicIps: [],
      blockedIps: [{ ip: '203.0.113.10', reason: 'High public AI usage', createdAt: '2026-12-01T00:00:00.000Z' }],
      proxySettings: { mode: 'off', customHeader: '', updatedAt: '' },
      platformManagedIp: false,
    },
  })
  saveClientIpProxySettingsAction.mockReset().mockResolvedValue({
    status: 'success',
    message: 'Saved',
    data: {
      users: [],
      topPublicIps: [],
      blockedIps: [],
      proxySettings: { mode: 'off', customHeader: '', updatedAt: '2026-12-13T00:00:00.000Z' },
      platformManagedIp: false,
    },
  })
})

describe('后台 Settings → Access 账号与风控页面', () => {
  it('支持账号封禁确认与全站 IP 黑名单封禁', async () => {
    render(await AdminSettingsAccessPage())
    expect(screen.getByRole('heading', { name: 'Signed-in accounts' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Client IP detection (reverse proxy)' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Site-wide IP blacklist' })).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Block' }))
    fireEvent.click(screen.getByRole('button', { name: 'Block' }))

    await waitFor(() => {
      expect(setUserControlStatusAction).toHaveBeenCalledWith({
        userId: 'user-2',
        status: 'blocked',
      })
    })

    fireEvent.click(screen.getAllByRole('button', { name: 'Block IP' })[0])
    await waitFor(() => {
      expect(blockIpAction).toHaveBeenCalledWith({
        ip: '203.0.113.10',
        reason: 'High public AI usage',
      })
    })

    fireEvent.click(screen.getByRole('button', { name: 'Save policy' }))
    await waitFor(() => {
      expect(saveClientIpProxySettingsAction).toHaveBeenCalledWith({
        mode: 'off',
        customHeader: '',
      })
    })
  })
})
