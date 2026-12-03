import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminSettingsAgentPage from './page'

const getAdminAgentSettingsPageData = vi.hoisted(() => vi.fn())
vi.mock('@/modules/agent/server/agent', () => ({ getAdminAgentSettingsPageData }))
vi.mock('next/navigation', async importOriginal => ({
  ...await importOriginal<typeof import('next/navigation')>(),
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}))

beforeEach(() => {
  getAdminAgentSettingsPageData.mockReset().mockResolvedValue({
    encryptionReady: true,
    providers: [],
    models: [],
    recentRuns: [],
  })
})

describe('后台 Settings → Agent 管理页', () => {
  it('未登录时由鉴权守卫抛出重定向', async () => {
    const denied = new Error('Redirect to sign-in')
    getAdminAgentSettingsPageData.mockRejectedValue(denied)
    await expect(AdminSettingsAgentPage()).rejects.toBe(denied)
  })

  it('渲染三个官方供应商入口、第三方供应商、模型清单与运行记录区域', async () => {
    render(await AdminSettingsAgentPage())
    expect(screen.getByRole('heading', { name: 'Official providers' })).toBeDefined()
    expect(screen.getByText('OpenAI')).toBeDefined()
    expect(screen.getByText('Anthropic')).toBeDefined()
    expect(screen.getByText('Google')).toBeDefined()
    expect(screen.getByRole('link', { name: 'Get OpenAI API key' }).getAttribute('href')).toBe(
      'https://platform.openai.com/api-keys',
    )
    expect(screen.getByRole('link', { name: 'Get Anthropic API key' }).getAttribute('href')).toBe(
      'https://console.anthropic.com/settings/keys',
    )
    expect(screen.getByRole('link', { name: 'Get Google API key' }).getAttribute('href')).toBe(
      'https://aistudio.google.com/apikey',
    )
    expect(screen.getByRole('heading', { name: 'Third-party providers' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Models' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Recent runs' })).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Add provider' }))
    expect(screen.getByLabelText('Provider name')).toBeDefined()
    expect(screen.getByLabelText('Base URL')).toBeDefined()
    expect(screen.getByPlaceholderText('https://.../v1')).toBeDefined()

    const protocolTrigger = screen.getByRole('combobox', { name: 'Protocol' })
    fireEvent.keyDown(protocolTrigger, { key: 'ArrowDown' })
    fireEvent.click(screen.getByRole('option', { name: 'Google Generative AI' }))
    expect(screen.getByPlaceholderText('https://.../v1beta')).toBeDefined()
    expect(screen.getAllByPlaceholderText('AIza...').some(el => el.id === 'provider-api-key')).toBe(true)
  })
})
