import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PostAgentDrawer } from './post-agent-drawer'

const mockUseChat = vi.hoisted(() => vi.fn())
const mockRefresh = vi.hoisted(() => vi.fn())

vi.mock('@ai-sdk/react', () => ({ useChat: mockUseChat }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mockRefresh }) }))

beforeEach(() => {
  mockRefresh.mockReset()
  mockUseChat.mockReset().mockReturnValue({
    messages: [],
    status: 'ready',
    error: undefined,
    sendMessage: vi.fn(),
    addToolApprovalResponse: vi.fn(),
    stop: vi.fn(),
    setMessages: vi.fn(),
  })
})

describe('PostAgentDrawer 文章编辑器侧滑抽屉', () => {
  it('点击 Agent assistant 按钮从右侧滑出助手面板并带入当前草稿上下文', () => {
    render(
      <PostAgentDrawer
        configured
        databaseConfigured
        model="gpt-4.1-mini"
        post={{
          id: '11111111-1111-4111-8111-111111111111',
          title: 'Current Draft Title',
          description: 'Desc',
          body: '# Hello',
          revisionId: 2,
        }}
        initialConversations={[]}
        initialDetail={null}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Agent assistant' }))

    expect(screen.getByRole('heading', { name: 'Writing assistant' })).toBeDefined()
    expect(screen.getByText('Current Draft Title')).toBeDefined()
    expect(screen.getByRole('button', { name: /读取当前文章草稿/ })).toBeDefined()
  })
})
