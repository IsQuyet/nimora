import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminOverviewPage from './page'

const getAdminOverviewData = vi.hoisted(() => vi.fn())

vi.mock('@/modules/agent/server/overview', () => ({ getAdminOverviewData }))

beforeEach(() => {
  getAdminOverviewData.mockReset().mockResolvedValue({
    posts: [
      {
        id: '3f4229bc-e848-47fc-88b0-358c90b111b5',
        title: 'Architecture Notes',
        description: 'Draft post',
        updatedAt: '2026-11-27T00:00:00.000Z',
        status: 'draft',
      },
    ],
    galleryItems: [],
    mediaCount: 0,
    storageSettings: {
      deployMode: 'self-hosted',
      hasPersistentDisk: true,
      encryptionReady: true,
      activeMode: 'local',
      mode: 'local',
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
    agentSettings: {
      encryptionReady: true,
      providers: [],
      models: [
        {
          id: 'm1',
          providerId: 'p1',
          providerName: 'OpenRouter',
          protocol: 'openai-chat',
          modelId: 'claude-sonnet-4-5',
          label: 'Claude Sonnet 4.5',
          isReasoning: false,
          isDefault: true,
          enabled: true,
          sortOrder: 0,
          createdAt: '2026-11-27T00:00:00.000Z',
        },
      ],
      recentRuns: [],
    },
  })
})

describe('后台 Overview 仪表盘', () => {
  it('未登录时由鉴权守卫抛出重定向', async () => {
    const denied = new Error('Redirect to sign-in')
    getAdminOverviewData.mockRejectedValue(denied)
    await expect(AdminOverviewPage()).rejects.toBe(denied)
  })

  it('聚合文章统计、媒体与存储就绪状态及 AI 默认模型入口', async () => {
    render(await AdminOverviewPage())

    expect(screen.getByRole('heading', { name: 'Overview', level: 1 })).toBeDefined()
    expect(screen.getByText('Architecture Notes')).toBeDefined()
    expect(screen.getByText('Local disk')).toBeDefined()
    expect(screen.getByText('Claude Sonnet 4.5')).toBeDefined()
    expect(screen.getByRole('link', { name: 'Manage posts' }).getAttribute('href')).toBe('/admin/posts')
    expect(screen.getByRole('link', { name: 'Agent settings' }).getAttribute('href')).toBe('/admin/settings/agent')
  })
})
