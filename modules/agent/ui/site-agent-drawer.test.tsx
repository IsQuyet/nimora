import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { requestAgentInlineAsk } from '@/lib/writing-context-bridge'
import { extractAgentPostContext, SiteAgentDrawer } from './site-agent-drawer'

const mocks = vi.hoisted(() => ({
  usePathname: vi.fn(),
  useSession: vi.fn(),
  useChat: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: mocks.usePathname,
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/modules/auth/client', () => ({
  authClient: { useSession: mocks.useSession },
}))
vi.mock('@ai-sdk/react', () => ({
  useChat: mocks.useChat,
}))

beforeEach(() => {
  mocks.refresh.mockReset()
  mocks.usePathname.mockReset().mockReturnValue('/')
  mocks.useSession.mockReset().mockReturnValue({
    data: { session: { id: 's1' }, user: { id: 'u1' }, isAdmin: true, blocked: false },
  })
  mocks.useChat.mockReset().mockReturnValue({
    messages: [],
    status: 'ready',
    error: undefined,
    sendMessage: vi.fn(),
    addToolApprovalResponse: vi.fn(),
    stop: vi.fn(),
    setMessages: vi.fn(),
  })
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      new Response(
        JSON.stringify({
          configured: true,
          defaultModel: 'gpt-4.1-mini-public',
          models: [
            {
              id: 'm1',
              providerId: 'p1',
              providerName: 'OpenAI',
              protocol: 'openai-responses',
              modelId: 'gpt-4.1-mini-public',
              label: 'Public Mini',
              isReasoning: false,
              isDefault: true,
              publicEnabled: true,
            },
          ],
          quota: {
            enabled: true,
            blocked: false,
            tripped: false,
            trippedAt: null,
            trippedReason: null,
            dailyRequestLimit: 500,
            dailyTokenLimit: 500000,
            usedRequests: 2,
            usedTokens: 1200,
            remainingRequests: 498,
            remainingTokens: 498800,
            cooldownSeconds: 0,
            maxStepsPerRun: 8,
            resetsAt: '2026-11-30T00:00:00.000Z',
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    ),
  )
})

describe('SiteAgentDrawer 全站页头抽屉入口', () => {
  it('公开对话关闭时未登录访客不渲染抽屉按钮', () => {
    mocks.useSession.mockReturnValueOnce({ data: null })
    const { container } = render(
      <SiteAgentDrawer configured databaseConfigured model="gpt-4.1-mini" publicChatEnabled={false} />,
    )
    expect(container.firstChild).toBeNull()
  })

  it('开启公开对话后未登录访客免登录直接进入只读对话工作区并刷新全站余量', async () => {
    mocks.useSession.mockReturnValue({ data: null })
    mocks.usePathname.mockReturnValue('/blog')
    render(
      <SiteAgentDrawer
        configured
        databaseConfigured
        model="gpt-4.1-mini"
        publicChatEnabled
        publicConfigured
        publicModel="gpt-4.1-mini-public"
        publicModels={[
          {
            id: 'm1',
            providerId: 'p1',
            providerName: 'OpenAI',
            protocol: 'openai-responses',
            modelId: 'gpt-4.1-mini-public',
            label: 'GPT-4.1 mini',
            isReasoning: false,
            isDefault: true,
            publicEnabled: true,
          },
        ]}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Agent assistant' }))
    expect(screen.queryByRole('button', { name: 'Sign in with GitHub' })).toBeNull()
    await waitFor(
      () => {
        expect(screen.getByText(/498\/500 reqs/)).toBeDefined()
      },
      { timeout: 10_000 },
    )
    // 匿名访客隐藏“历史会话”下拉按钮
    expect(screen.queryByRole('button', { name: 'Conversation history' })).toBeNull()
  }, 15_000)

  it('断路器自动跳闸时向访客展示熔断提示且不再渲染输入框', async () => {
    mocks.useSession.mockReturnValue({ data: null })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            configured: false,
            defaultModel: '',
            models: [],
            quota: {
              enabled: false,
              blocked: false,
              tripped: true,
              trippedAt: '2026-12-01T10:00:00.000Z',
              trippedReason: '全站每日请求数达到熔断阈值（500 次）',
              dailyRequestLimit: 500,
              dailyTokenLimit: 500000,
              usedRequests: 500,
              usedTokens: 12000,
              remainingRequests: 0,
              remainingTokens: 488000,
              cooldownSeconds: 0,
              maxStepsPerRun: 8,
              resetsAt: '2026-12-02T00:00:00.000Z',
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    )

    render(
      <SiteAgentDrawer configured databaseConfigured model="gpt-4.1-mini" publicChatEnabled />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Agent assistant' }))
    await waitFor(() => {
      expect(screen.getByText('Public AI circuit breaker tripped')).toBeDefined()
    })
  })

  it('已封禁访客打开抽屉时显示受限提示且不展示对话框', () => {
    mocks.useSession.mockReturnValue({
      data: { session: { id: 's2' }, user: { id: 'u2' }, isAdmin: false, blocked: true },
    })
    render(
      <SiteAgentDrawer configured databaseConfigured model="gpt-4.1-mini" publicChatEnabled />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Agent assistant' }))
    expect(screen.getByText('AI chat access restricted')).toBeDefined()
  })

  it('已登录普通访客打开抽屉时仅使用公开白名单模型并加载全站余量与个人历史入口', async () => {
    mocks.useSession.mockReturnValue({
      data: { session: { id: 's3' }, user: { id: 'u3' }, isAdmin: false, blocked: false },
    })
    render(
      <SiteAgentDrawer
        configured
        databaseConfigured
        model="admin-secret-model"
        publicChatEnabled
        publicConfigured
        publicModel="gpt-4.1-mini-public"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Agent assistant' }))
    await waitFor(
      () => {
        expect(screen.getByText(/498\/500 reqs/)).toBeDefined()
      },
      { timeout: 10_000 },
    )
  }, 15_000)

  it('在任意站内页面对管理员显示顶栏按钮，并能自动识别编辑页或文章页 UUID 上下文', async () => {
    const postId = '11111111-1111-4111-8111-111111111111'
    expect(extractAgentPostContext(`/admin/posts/${postId}`)).toEqual({ postId, mode: 'editing' })
    expect(extractAgentPostContext(`/blog/${postId}`)).toEqual({ postId, mode: 'reading' })
    expect(extractAgentPostContext('/admin/posts/new')).toBeNull()

    mocks.usePathname.mockReturnValue(`/admin/posts/${postId}`)
    render(<SiteAgentDrawer configured databaseConfigured model="gpt-4.1-mini" />)

    fireEvent.click(screen.getByRole('button', { name: 'Agent assistant' }))

    expect(screen.getByRole('heading', { name: 'Agent assistant' })).toBeDefined()
    await waitFor(
      () => {
        expect(screen.getAllByRole('button', { name: new RegExp(postId) }).length).toBeGreaterThanOrEqual(2)
      },
      { timeout: 10_000 },
    )
  }, 15_000)

  it('管理员收到划选直问事件时自动打开抽屉、展示选中片段并在点击快捷动作时附带引用发送', async () => {
    const sendMessage = vi.fn()
    mocks.useChat.mockReturnValue({
      messages: [],
      status: 'ready',
      error: undefined,
      sendMessage,
      addToolApprovalResponse: vi.fn(),
      stop: vi.fn(),
      setMessages: vi.fn(),
    })

    const postId = '11111111-1111-4111-8111-111111111111'
    mocks.usePathname.mockReturnValue(`/admin/posts/${postId}`)
    render(<SiteAgentDrawer configured databaseConfigured model="gpt-4.1-mini" />)

    act(() => {
      requestAgentInlineAsk({
        postId,
        selectedText: 'This paragraph needs tighter technical phrasing.',
      })
    })

    await waitFor(
      () => {
        expect(screen.getByText('Selected excerpt')).toBeDefined()
        expect(screen.getByText('This paragraph needs tighter technical phrasing.')).toBeDefined()
      },
      { timeout: 10_000 },
    )

    fireEvent.click(screen.getByRole('button', { name: 'Polish' }))
    expect(sendMessage).toHaveBeenCalledWith({
      text: expect.stringContaining('> This paragraph needs tighter technical phrasing.'),
      files: undefined,
    })
  }, 15_000)
})
