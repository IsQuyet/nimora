import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SystemSecurityPanel } from './system-security-panel'

const replaceMock = vi.hoisted(() => vi.fn())
const refreshMock = vi.hoisted(() => vi.fn())
const rotateLocalAuthSecretAction = vi.hoisted(() => vi.fn())
const testSystemModelAction = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ replace: replaceMock, refresh: refreshMock }),
}))

vi.mock('../server/actions/security', () => ({
  rotateLocalAuthSecretAction,
}))

vi.mock('../server/actions/providers', () => ({
  saveSystemProviderAction: vi.fn(),
  deleteSystemProviderAction: vi.fn(),
  fetchSystemProviderModelsAction: vi.fn(),
  importSystemModelsAction: vi.fn(),
  saveSystemModelAction: vi.fn(),
  deleteSystemModelAction: vi.fn(),
  testSystemModelAction,
}))

beforeEach(() => {
  replaceMock.mockReset()
  refreshMock.mockReset()
  rotateLocalAuthSecretAction.mockReset().mockResolvedValue({
    status: 'success',
    reencrypted: 2,
    message: 'Rotated local master key and re-encrypted 2 stored credentials. Please sign in again.',
  })
  testSystemModelAction.mockReset().mockResolvedValue({
    ok: true,
    message: 'Connection OK (42ms).',
  })
})

describe('系统与凭据综合面板（SystemSecurityPanel）', () => {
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

  it('支持单模型独立连通性测试与弹窗式对象存储配置', async () => {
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
              isReasoning: false,
              isDefault: true,
              enabled: true,
              publicEnabled: false,
              sortOrder: 0,
              createdAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          storageSettings: {
            deployMode: 'serverless',
            hasPersistentDisk: false,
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
          },
        }}
      />,
    )

    expect(screen.getByText('Environment variable (AUTH_SECRET)')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Rotate local master key' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Test' }))
    await waitFor(() => {
      expect(testSystemModelAction).toHaveBeenCalledWith('mod-1')
    })

    fireEvent.click(screen.getByRole('button', { name: 'Configure storage' }))
    expect(screen.getByRole('dialog')).toBeDefined()
    expect(screen.getByLabelText('Bucket')).toBeDefined()
  })
})
