import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminSettingsAccessPage from './page'

const refreshMock = vi.hoisted(() => vi.fn())
const getAdminAccessControlPageData = vi.hoisted(() => vi.fn())
const setUserControlStatusAction = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ replace: vi.fn(), refresh: refreshMock }),
}))
vi.mock('@/modules/access/server/access', () => ({ getAdminAccessControlPageData }))
vi.mock('@/modules/access/server/actions/access', () => ({
  setUserControlStatusAction,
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
})

describe('后台 Settings → Access 账号权限页面', () => {
  it('支持账号封禁确认并仅允许限制普通成员', async () => {
    render(await AdminSettingsAccessPage())
    expect(screen.getByRole('heading', { name: 'Signed-in accounts' })).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Block' }))
    fireEvent.click(screen.getByRole('button', { name: 'Block' }))

    await waitFor(() => {
      expect(setUserControlStatusAction).toHaveBeenCalledWith({
        userId: 'user-2',
        status: 'blocked',
      })
    })
  })
})
