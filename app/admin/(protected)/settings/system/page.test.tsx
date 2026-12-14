import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AGENT_SETTINGS_UPDATED_EVENT } from '@/lib/writing-context-bridge'
import AdminSettingsSystemPage from './page'

const mocks = vi.hoisted(() => ({
  withAdmin: vi.fn(),
  withDatabase: vi.fn(),
  getSystemSecurityData: vi.fn(),
  listProviders: vi.fn(),
  listModelConfigs: vi.fn(),
  getMediaStorageSettingsView: vi.fn(),
  getCommentWebhookSettingsView: vi.fn(),
  fetchLlmProviderModelsAction: vi.fn(),
  importLlmModelsAction: vi.fn(),
  testLlmModelAction: vi.fn(),
  routerRefresh: vi.fn(),
}))

vi.mock('@/lib/server/database', () => ({ withDatabase: mocks.withDatabase }))
vi.mock('@/modules/auth/server/admin', () => ({ withAdmin: mocks.withAdmin }))
vi.mock('@/modules/system/server/security', () => ({ getSystemSecurityData: mocks.getSystemSecurityData }))
vi.mock('@/modules/llm/server/runtime', () => ({
  listProviders: mocks.listProviders,
  listModelConfigs: mocks.listModelConfigs,
}))
vi.mock('@/modules/llm/server/actions/providers', () => ({
  saveLlmProviderAction: vi.fn(),
  deleteLlmProviderAction: vi.fn(),
  fetchLlmProviderModelsAction: mocks.fetchLlmProviderModelsAction,
  importLlmModelsAction: mocks.importLlmModelsAction,
  saveLlmModelAction: vi.fn(),
  deleteLlmModelAction: vi.fn(),
  testLlmModelAction: mocks.testLlmModelAction,
}))
vi.mock('@/modules/media/server/storage', () => ({ getMediaStorageSettingsView: mocks.getMediaStorageSettingsView }))
vi.mock('@/modules/comments/server/credentials-webhook', () => ({
  getCommentWebhookSettingsView: mocks.getCommentWebhookSettingsView,
}))
vi.mock('@/modules/preferences/server/locale', () => ({ getRequestLocale: vi.fn(async () => 'en') }))
vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
  useRouter: () => ({ replace: vi.fn(), refresh: mocks.routerRefresh }),
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.withAdmin.mockImplementation(async (op: () => Promise<unknown>) => ({
    authorized: true,
    value: await op(),
  }))
  mocks.withDatabase.mockImplementation(async (op: (db: unknown) => Promise<unknown>) => op({}))
  mocks.getSystemSecurityData.mockResolvedValue({
    deployMode: 'self-hosted',
    providerLabel: 'local',
    hasPersistentDisk: true,
    databaseConfigured: true,
    mediaStorageConfigured: true,
    authConfigured: true,
    authSecretSource: 'file',
    encryptionReady: true,
  })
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
      isDefault: true,
      enabled: true,
      publicEnabled: false,
      sortOrder: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ])
  mocks.getMediaStorageSettingsView.mockResolvedValue({
    deployMode: 'self-hosted',
    hasPersistentDisk: true,
    encryptionReady: true,
    mode: 's3',
    activeMode: 's3',
    bucket: 'nimora-media',
    region: 'auto',
    endpoint: 'https://r2.example.com',
    accessKeyId: 'AKIA...',
    hasSecretAccessKey: true,
    secretAccessKeyMask: '••••',
    keyPrefix: 'media',
    forcePathStyle: false,
    updatedAt: null,
  })
  mocks.getCommentWebhookSettingsView.mockResolvedValue({
    enabled: false,
    hasWebhookUrl: false,
    webhookUrlMask: '',
    encryptionReady: true,
    updatedAt: null,
  })
  mocks.testLlmModelAction.mockResolvedValue({ ok: true, message: 'Connection OK (42ms).' })
})

describe('后台 Settings → System 页面（组合根）', () => {
  it('未登录时由鉴权守卫抛出重定向', async () => {
    mocks.withAdmin.mockResolvedValueOnce({ authorized: false })
    await expect(AdminSettingsSystemPage()).rejects.toThrow('NEXT_REDIRECT:/login')
  })

  it('按顺序组合运行状态、媒体存储弹窗、AI 供应商与单模型探活、评论 Webhook 弹窗以及底部主密钥安全区', async () => {
    render(await AdminSettingsSystemPage())
    const runtimeHeading = screen.getByRole('heading', { name: 'Runtime & storage status' })
    const storageHeading = screen.getByRole('heading', { name: 'Media storage' })
    const aiHeading = screen.getByRole('heading', { name: 'AI providers & model registration' })
    const webhookHeading = screen.getByRole('heading', { name: 'New Comment Webhook Notification (Optional)' })
    const masterKeyHeading = screen.getByRole('heading', { name: 'Master Key & Encryption' })
    expect(runtimeHeading.compareDocumentPosition(storageHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(storageHeading.compareDocumentPosition(aiHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(aiHeading.compareDocumentPosition(webhookHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(webhookHeading.compareDocumentPosition(masterKeyHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Rotate local master key' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Official providers' })).toBeDefined()

    // 三家官方供应商卡片均应紧挨名称渲染对应的正版模型 SVG 图标（OpenAI 自适应单色、Claude 陶橙星芒、Gemini 四色渐变）
    const openAiLabel = screen.getByText('OpenAI')
    const openAiSvg = openAiLabel.previousElementSibling
    expect(openAiSvg?.tagName.toLowerCase()).toBe('svg')
    expect(openAiSvg?.getAttribute('fill')).toBe('currentColor')

    const anthropicLabel = screen.getByText('Anthropic')
    const anthropicSvg = anthropicLabel.previousElementSibling
    expect(anthropicSvg?.tagName.toLowerCase()).toBe('svg')
    expect(anthropicSvg?.querySelector('path')?.getAttribute('fill')).toBe('#D97757')

    const googleLabel = screen.getByText('Google')
    const googleSvg = googleLabel.previousElementSibling
    expect(googleSvg?.tagName.toLowerCase()).toBe('svg')
    expect(googleSvg?.querySelectorAll('linearGradient')).toHaveLength(3)

    fireEvent.click(screen.getByRole('button', { name: 'Test' }))
    await waitFor(() => {
      expect(mocks.testLlmModelAction).toHaveBeenCalledWith('mod-1')
    })

    fireEvent.click(screen.getByRole('button', { name: 'Configure storage' }))
    expect(screen.getByRole('dialog')).toBeDefined()
    expect(screen.getByLabelText('Bucket')).toBeDefined()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    fireEvent.click(screen.getByRole('button', { name: 'Configure webhook' }))
    expect(screen.getByLabelText('Webhook URL (write-only)')).toBeDefined()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    fireEvent.click(screen.getByRole('button', { name: 'Add provider' }))
    expect(screen.getByLabelText('Provider name')).toBeDefined()
    expect(screen.queryByText(/zero-data-retention/i)).toBeNull()
  })

  it('拉取模型默认零预选、标出已添加模型、支持局部并发锁且导入时通过事件通知而非整页刷新', async () => {
    mocks.fetchLlmProviderModelsAction.mockResolvedValueOnce({
      ok: true,
      models: ['gpt-5', 'gpt-4.1-mini', 'o3-mini'],
      message: 'Connected (3 models found).',
    })
    mocks.importLlmModelsAction.mockResolvedValueOnce({
      status: 'success',
      providers: await mocks.listProviders(),
      models: [
        ...(await mocks.listModelConfigs()),
        {
          id: 'mod-2',
          providerId: 'prov-1',
          providerName: 'OpenAI',
          protocol: 'openai-responses',
          modelId: 'o3-mini',
          label: 'o3-mini',
          isDefault: false,
          enabled: true,
          publicEnabled: false,
          sortOrder: 1,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    })

    const deferredTest: { resolve: ((value: { ok: boolean; message: string }) => void) | null } = {
      resolve: null,
    }
    mocks.testLlmModelAction.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          deferredTest.resolve = resolve
        }),
    )

    const onAgentUpdated = vi.fn()
    window.addEventListener(AGENT_SETTINGS_UPDATED_EVENT, onAgentUpdated)
    try {
      render(await AdminSettingsSystemPage())

      // 1) 单模型测试进行中，不冻结其他供应商卡片的 Fetch/Save 按钮
      const testButton = screen.getByRole('button', { name: 'Test' })
      fireEvent.click(testButton)
      await waitFor(() => {
        expect((screen.getByRole('button', { name: 'Testing…' }) as HTMLButtonElement).disabled).toBe(true)
      })
      const fetchButtons = screen.getAllByRole('button', { name: 'Fetch' }) as HTMLButtonElement[]
      expect(fetchButtons[0].disabled).toBe(false)
      expect(fetchButtons[1].disabled).toBe(false)

      // 2) 拉取 OpenAI 模型：默认不预选前 6 个，已存在的 gpt-5 标记为 Added 且禁用
      fireEvent.click(fetchButtons[0])
      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeDefined()
      })
      const importBtn = screen.getByRole('button', { name: 'Import (0)' }) as HTMLButtonElement
      expect(importBtn.disabled).toBe(true)
      expect(screen.getByText('Added')).toBeDefined()

      // 筛选并只勾选 o3-mini 导入
      fireEvent.change(screen.getByLabelText('Filter model IDs…'), { target: { value: 'o3' } })
      expect(screen.queryByText('gpt-4.1-mini')).toBeNull()
      fireEvent.click(screen.getByText('o3-mini'))
      fireEvent.click(screen.getByRole('button', { name: 'Import (1)' }))

      await waitFor(() => {
        expect(mocks.importLlmModelsAction).toHaveBeenCalledWith({
          providerId: 'prov-1',
          modelIds: ['o3-mini'],
        })
      })
      expect(onAgentUpdated).toHaveBeenCalled()
      expect(mocks.routerRefresh).not.toHaveBeenCalled()

      deferredTest.resolve?.({ ok: true, message: 'OK' })
      await waitFor(() => {
        expect(screen.getAllByRole('button', { name: 'Test' }).length).toBeGreaterThanOrEqual(2)
      })
    } finally {
      window.removeEventListener(AGENT_SETTINGS_UPDATED_EVENT, onAgentUpdated)
    }
  })
})
