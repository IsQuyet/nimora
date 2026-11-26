import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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
    data: { session: { id: 's1' }, user: { id: 'u1' } },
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
})

describe('SiteAgentDrawer 全站页头抽屉入口', () => {
  it('未登录访客或身处 /admin/agent 页面时不渲染抽屉按钮', () => {
    mocks.useSession.mockReturnValueOnce({ data: null })
    const { container, rerender } = render(
      <SiteAgentDrawer configured databaseConfigured model="gpt-4.1-mini" />,
    )
    expect(container.firstChild).toBeNull()

    mocks.usePathname.mockReturnValue('/admin/agent')
    rerender(<SiteAgentDrawer configured databaseConfigured model="gpt-4.1-mini" />)
    expect(container.firstChild).toBeNull()
  })

  it('在任意站内页面对管理员显示顶栏按钮，并能自动识别编辑页或文章页 UUID 上下文', () => {
    const postId = '11111111-1111-4111-8111-111111111111'
    expect(extractAgentPostContext(`/admin/posts/${postId}`)).toEqual({ postId, mode: 'editing' })
    expect(extractAgentPostContext(`/blog/${postId}`)).toEqual({ postId, mode: 'reading' })
    expect(extractAgentPostContext('/admin/posts/new')).toBeNull()

    mocks.usePathname.mockReturnValue(`/admin/posts/${postId}`)
    render(<SiteAgentDrawer configured databaseConfigured model="gpt-4.1-mini" />)

    fireEvent.click(screen.getByRole('button', { name: 'Agent assistant' }))

    expect(screen.getByRole('heading', { name: 'Agent assistant' })).toBeDefined()
    expect(screen.getAllByRole('button', { name: new RegExp(postId) }).length).toBeGreaterThanOrEqual(2)
  })
})
