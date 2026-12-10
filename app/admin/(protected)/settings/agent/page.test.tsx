import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminSettingsAgentPage from './page'

const mocks = vi.hoisted(() => ({
  withAdmin: vi.fn(),
  withDatabase: vi.fn(),
  listProviders: vi.fn(),
  listModelConfigs: vi.fn(),
  getAgentPolicySettingsData: vi.fn(),
}))

vi.mock('@/lib/server/database', () => ({ withDatabase: mocks.withDatabase }))
vi.mock('@/modules/auth/server/admin', () => ({ withAdmin: mocks.withAdmin }))
vi.mock('@/modules/llm/server/runtime', () => ({
  listProviders: mocks.listProviders,
  listModelConfigs: mocks.listModelConfigs,
}))
vi.mock('@/modules/agent-policy/server/store', () => ({
  getAgentPolicySettingsData: mocks.getAgentPolicySettingsData,
}))
vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.withAdmin.mockImplementation(async (op: () => Promise<unknown>) => ({
    authorized: true,
    value: await op(),
  }))
  mocks.withDatabase.mockImplementation(async (op: (db: unknown) => Promise<unknown>) => op({}))
  mocks.listProviders.mockResolvedValue([
    {
      id: 'prov-1',
      name: 'OpenAI',
      protocol: 'openai-responses',
      baseUrl: '',
      hasApiKey: true,
      apiKeyMask: 'sk-•••',
      enabled: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ])
  mocks.listModelConfigs.mockResolvedValue([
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
  ])
  mocks.getAgentPolicySettingsData.mockResolvedValue({
    policy: {
      publicChatEnabled: false,
      dailyRequestLimit: 500,
      dailyTokenLimit: 500_000,
      maxStepsPerRun: 8,
      trippedAt: null,
      trippedReason: null,
      updatedAt: '',
    },
    writingMemory: '',
    todayGlobalUsage: { usageDate: '2026-12-01', requestCount: 0, tokenCount: 0 },
    recentRuns: [],
  })
})

describe('后台 Settings → Agent 管理页（组合根：无密钥策略域）', () => {
  it('未登录时由鉴权守卫抛出重定向', async () => {
    mocks.withAdmin.mockResolvedValueOnce({ authorized: false })
    await expect(AdminSettingsAgentPage()).rejects.toThrow('NEXT_REDIRECT:/login')
  })

  it('渲染模型启用开关、写作规范、公开断路器策略与运行记录，不暴露供应商密钥表单或废弃冷却项', async () => {
    render(await AdminSettingsAgentPage())
    expect(screen.getByRole('heading', { name: 'Model availability & public scope' })).toBeDefined()
    expect(screen.getByText('GPT-5')).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Author writing guidelines / memory' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Public AI & Circuit Breaker' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Recent runs' })).toBeDefined()

    expect(screen.queryByRole('heading', { name: 'Official providers' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add provider' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Public AI IP blacklist' })).toBeNull()
    expect(screen.queryByLabelText(/cooldown/i)).toBeNull()
  })
})
