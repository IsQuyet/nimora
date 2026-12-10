import { render, screen } from '@testing-library/react'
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
    providers: [
      {
        id: 'prov-1',
        name: 'OpenAI',
        protocol: 'openai-responses',
        baseUrl: '',
        hasApiKey: true,
        apiKeyMask: 'sk-•••',
        enabled: true,
        statelessStore: false,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    models: [
      {
        id: 'mod-1',
        providerId: 'prov-1',
        providerName: 'OpenAI',
        protocol: 'openai-responses',
        modelId: 'gpt-5',
        label: 'GPT-5',
        isReasoning: true,
        isDefault: true,
        enabled: true,
        publicEnabled: false,
        sortOrder: 0,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    recentRuns: [],
  })
})

describe('后台 Settings → Agent 管理页（无密钥策略域）', () => {
  it('未登录时由鉴权守卫抛出重定向', async () => {
    const denied = new Error('Redirect to sign-in')
    getAdminAgentSettingsPageData.mockRejectedValue(denied)
    await expect(AdminSettingsAgentPage()).rejects.toBe(denied)
  })

  it('渲染模型启用开关、写作规范、公开断路器策略与运行记录，不暴露供应商密钥表单', async () => {
    render(await AdminSettingsAgentPage())
    expect(screen.getByRole('heading', { name: 'Model availability & public scope' })).toBeDefined()
    expect(screen.getByText('GPT-5')).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Author writing guidelines / memory' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Public AI & Circuit Breaker' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Recent runs' })).toBeDefined()

    expect(screen.queryByRole('heading', { name: 'Official providers' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add provider' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Public AI IP blacklist' })).toBeNull()
  })
})
