import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminSettingsPreferencesPage from './page'

const refreshMock = vi.hoisted(() => vi.fn())
const getAdminPreferencesPageData = vi.hoisted(() => vi.fn())
const saveSitePreferencesAction = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ replace: vi.fn(), refresh: refreshMock }),
}))
vi.mock('@/modules/preferences/server/locale', () => ({ getAdminPreferencesPageData }))
vi.mock('@/modules/preferences/server/actions/preferences', () => ({ saveSitePreferencesAction }))

beforeEach(() => {
  refreshMock.mockReset()
  getAdminPreferencesPageData.mockReset().mockResolvedValue({
    defaultLocale: 'auto',
    editorDiffGutter: true,
    accent: { mode: 'neutral' },
  })
  saveSitePreferencesAction.mockReset().mockResolvedValue({
    status: 'success',
    preferences: {
      defaultLocale: 'auto',
      editorDiffGutter: false,
      accent: { mode: 'neutral' },
    },
  })
})

describe('后台 Settings → Preferences 页面', () => {
  it('独立展示全站偏好设置并保存至 site_preferences', async () => {
    render(await AdminSettingsPreferencesPage())
    expect(screen.getByRole('heading', { name: 'Site preferences' })).toBeDefined()
    expect(screen.getByLabelText('Default site language')).toBeDefined()

    const diffSwitch = screen.getByRole('switch', { name: 'Editor diff gutter markers' })
    fireEvent.click(diffSwitch)
    fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }))

    await waitFor(() => {
      expect(saveSitePreferencesAction).toHaveBeenCalledWith({
        defaultLocale: 'auto',
        editorDiffGutter: false,
        accent: { mode: 'neutral' },
      })
    })
  })
})
