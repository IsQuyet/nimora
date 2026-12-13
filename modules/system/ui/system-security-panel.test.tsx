import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SystemMasterKeyPanel, SystemRuntimeStatusCard } from './system-security-panel'

const replaceMock = vi.hoisted(() => vi.fn())
const refreshMock = vi.hoisted(() => vi.fn())
const rotateLocalAuthSecretAction = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ replace: replaceMock, refresh: refreshMock }),
}))

vi.mock('../server/actions/security', () => ({
  rotateLocalAuthSecretAction,
}))

beforeEach(() => {
  replaceMock.mockReset()
  refreshMock.mockReset()
  rotateLocalAuthSecretAction.mockReset().mockResolvedValue({
    status: 'success',
    reencrypted: 2,
    message: 'Rotated local master key and re-encrypted 2 stored credentials. Please sign in again.',
  })
})

describe('系统底座与主密钥面板（SystemSecurityPanel）', () => {
  it('自托管文件模式下展示本地轮换按钮，确认后执行热轮换并跳转登录页', async () => {
    const initial = {
      deployMode: 'self-hosted' as const,
      providerLabel: 'local',
      hasPersistentDisk: true,
      databaseConfigured: true,
      mediaStorageConfigured: true,
      authConfigured: true,
      authSecretSource: 'file' as const,
      encryptionReady: true,
    }
    render(
      <>
        <SystemRuntimeStatusCard initial={initial} />
        <SystemMasterKeyPanel initial={initial} />
      </>,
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

  it('环境变量托管模式下不显示本地轮换按钮', () => {
    render(
      <SystemMasterKeyPanel
        initial={{
          deployMode: 'serverless',
          providerLabel: 'vercel',
          hasPersistentDisk: false,
          databaseConfigured: true,
          mediaStorageConfigured: true,
          authConfigured: true,
          authSecretSource: 'env',
          encryptionReady: true,
        }}
      />,
    )

    expect(screen.getByText('Environment variable (AUTH_SECRET)')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Rotate local master key' })).toBeNull()
  })
})
