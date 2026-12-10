import { fireEvent, render, screen } from '@testing-library/react'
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
    providers: [],
    models: [],
    storageSettings: {
      deployMode: 'self-hosted',
      hasPersistentDisk: true,
      encryptionReady: true,
      mode: 'local',
      activeMode: 'local',
      bucket: '',
      region: 'auto',
      endpoint: '',
      accessKeyId: '',
      hasSecretAccessKey: false,
      secretAccessKeyMask: '',
      keyPrefix: 'media',
      forcePathStyle: false,
      updatedAt: null,
    },
    webhookSettings: {
      enabled: false,
      hasWebhookUrl: false,
      webhookUrlMask: '',
      encryptionReady: true,
      updatedAt: null,
    },
  })
})

describe('后台 Settings → System 页面', () => {
  it('未登录时由鉴权守卫抛出重定向', async () => {
    const denied = new Error('Redirect to sign-in')
    getAdminSystemSettingsPageData.mockRejectedValue(denied)
    await expect(AdminSettingsSystemPage()).rejects.toBe(denied)
  })

  it('集中展示运行环境、主密钥轮换、AI 供应商接入（弹窗表单）与对象存储/通知', async () => {
    render(await AdminSettingsSystemPage())
    expect(screen.getByRole('heading', { name: 'Runtime & storage status' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Master Key & Encryption' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Rotate local master key' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'AI providers & model registration' })).toBeDefined()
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
    expect(screen.getByRole('heading', { name: 'Object storage & notifications' })).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Add provider' }))
    expect(screen.getByLabelText('Provider name')).toBeDefined()
    expect(screen.getByLabelText('Base URL')).toBeDefined()
    expect(screen.getByPlaceholderText('https://.../v1')).toBeDefined()

    const protocolTrigger = screen.getByRole('combobox', { name: 'Protocol' })
    fireEvent.keyDown(protocolTrigger, { key: 'ArrowDown' })
    fireEvent.click(screen.getByRole('option', { name: 'Google Generative AI' }))
    expect(screen.getByPlaceholderText('https://.../v1beta')).toBeDefined()
    expect(screen.getAllByPlaceholderText('AIza...').some(el => el.id === 'provider-api-key')).toBe(true)
    expect(screen.queryByText(/zero-data-retention/i)).toBeNull()
  })
})
