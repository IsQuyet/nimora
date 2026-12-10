import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminSettingsSystemPage from './page'

const getAdminSystemSettingsPageData = vi.hoisted(() => vi.fn())
vi.mock('@/modules/system/server/security', () => ({ getAdminSystemSettingsPageData }))
vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}))

beforeEach(() => {
  getAdminSystemSettingsPageData.mockReset().mockResolvedValue({
    deployMode: 'self-hosted',
    providerLabel: 'local',
    hasPersistentDisk: true,
    databaseConfigured: true,
    mediaStorageConfigured: true,
    authConfigured: true,
    authSecretSource: 'file',
    encryptionReady: true,
    users: [],
  })
})

describe('后台 Settings → System 页面', () => {
  it('未登录时由鉴权守卫抛出重定向', async () => {
    const denied = new Error('Redirect to sign-in')
    getAdminSystemSettingsPageData.mockRejectedValue(denied)
    await expect(AdminSettingsSystemPage()).rejects.toBe(denied)
  })

  it('独立展示运行环境状态、主密钥管理与已登录账号权限', async () => {
    render(await AdminSettingsSystemPage())
    expect(screen.getByRole('heading', { name: 'Runtime & storage status' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Master Key & Account Access' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Rotate local master key' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Signed-in accounts' })).toBeDefined()
  })
})
