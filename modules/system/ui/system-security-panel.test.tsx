import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SystemSecurityPanel } from './system-security-panel'

const replaceMock = vi.hoisted(() => vi.fn())
const refreshMock = vi.hoisted(() => vi.fn())
const rotateLocalAuthSecretAction = vi.hoisted(() => vi.fn())
const setUserControlStatusAction = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ replace: replaceMock, refresh: refreshMock }),
}))

vi.mock('../server/actions/security', () => ({
  rotateLocalAuthSecretAction,
}))

vi.mock('@/modules/auth/server/actions/users', () => ({
  setUserControlStatusAction,
}))

beforeEach(() => {
  replaceMock.mockReset()
  refreshMock.mockReset()
  rotateLocalAuthSecretAction.mockReset().mockResolvedValue({
    status: 'success',
    reencrypted: 2,
    message: 'Rotated local master key and re-encrypted 2 stored credentials. Please sign in again.',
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

describe('系统安全与账号权限面板（SystemSecurityPanel）', () => {
  it('自托管文件模式下展示本地轮换按钮，确认后执行热轮换并跳转登录页', async () => {
    render(
      <SystemSecurityPanel
        initial={{
          deployMode: 'self-hosted',
          providerLabel: 'local',
          hasPersistentDisk: true,
          databaseConfigured: true,
          mediaStorageConfigured: true,
          authConfigured: true,
          authSecretSource: 'file',
          encryptionReady: true,
          users: [],
        }}
      />,
    )

    expect(screen.getByText('Runtime & storage status')).toBeDefined()
    expect(screen.getByText('Local data file (.data/auth-secret)')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Rotate local master key' }))
    fireEvent.click(screen.getByRole('button', { name: 'Rotate & sign out' }))

    await waitFor(() => {
      expect(rotateLocalAuthSecretAction).toHaveBeenCalledTimes(1)
      expect(replaceMock).toHaveBeenCalledWith('/login')
    })
  })

  it('环境变量模式下隐藏本地轮换按钮，并支持限制普通已登录账号', async () => {
    render(
      <SystemSecurityPanel
        initial={{
          deployMode: 'serverless',
          providerLabel: 'vercel',
          hasPersistentDisk: false,
          databaseConfigured: true,
          mediaStorageConfigured: true,
          authConfigured: true,
          authSecretSource: 'env',
          encryptionReady: true,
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
        }}
      />,
    )

    expect(screen.getByText('Environment variable (AUTH_SECRET)')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Rotate local master key' })).toBeNull()

    const blockButtons = screen.getAllByRole('button', { name: 'Block' })
    expect(blockButtons).toHaveLength(1)
    fireEvent.click(blockButtons[0])
    fireEvent.click(screen.getByRole('button', { name: 'Block' }))

    await waitFor(() => {
      expect(setUserControlStatusAction).toHaveBeenCalledWith({
        userId: 'user-2',
        status: 'blocked',
      })
    })
  })
})
