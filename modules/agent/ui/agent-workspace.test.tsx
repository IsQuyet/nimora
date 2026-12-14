import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '@/lib/i18n'
import type { AdminAgentUIMessage } from '../model'
import { AgentWorkspace } from './agent-workspace'

const mockUseChat = vi.hoisted(() => vi.fn())
const sendMessage = vi.fn()
const addToolApprovalResponse = vi.fn()
const stop = vi.fn()
const setMessages = vi.fn()

vi.mock('@ai-sdk/react', () => ({
  useChat: mockUseChat,
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

beforeEach(() => {
  sendMessage.mockReset()
  addToolApprovalResponse.mockReset()
  stop.mockReset()
  setMessages.mockReset()
  mockUseChat.mockImplementation(() => ({
    messages: [] as AdminAgentUIMessage[],
    status: 'ready',
    error: undefined,
    sendMessage,
    addToolApprovalResponse,
    stop,
    setMessages,
  }))
})

describe('AgentWorkspace 组件', () => {
  it('空状态展示快捷提问按钮并在点击后发送消息', () => {
    render(<AgentWorkspace configured databaseConfigured model="gpt-4.1-mini" />)

    const suggestion = screen.getByRole('button', {
      name: /List all posts including drafts/,
    })
    fireEvent.click(suggestion)

    expect(sendMessage).toHaveBeenCalledWith({
      text: expect.stringContaining('List all posts including drafts'),
      files: undefined,
    })
  })

  it('在中文 I18nProvider 下切换为中文快捷提问，并在删除历史对话前弹出确认框', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    try {
      render(
        <I18nProvider locale="zh" preference="zh">
          <AgentWorkspace
            configured
            databaseConfigured
            variant="page"
            model="gpt-4.1-mini"
            initialConversations={[
              {
                id: '44444444-4444-4444-8444-444444444444',
                title: 'Architecture notes',
                postId: null,
                model: 'gpt-4.1-mini',
                createdAt: '2026-11-28T00:00:00Z',
                updatedAt: '2026-11-28T00:00:00Z',
                messageCount: 2,
              },
            ]}
          />
        </I18nProvider>,
      )

      expect(screen.getByRole('button', { name: /盘点所有文章/ })).toBeDefined()

      fireEvent.click(screen.getByRole('button', { name: '删除对话 Architecture notes' }))
      expect(fetchMock).not.toHaveBeenCalled()
      expect(screen.getByText('确认删除这条对话？')).toBeDefined()

      fireEvent.click(screen.getByRole('button', { name: '删除' }))
      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          '/api/admin/agent/conversations/44444444-4444-4444-8444-444444444444',
          { method: 'DELETE' },
        )
      })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('能统一渲染工具调用卡片、详情展开以及含站内图片的 Markdown 回复', () => {
    const messages: AdminAgentUIMessage[] = [
      {
        id: 'u1',
        role: 'user',
        parts: [{ type: 'text', text: '列出所有草稿' }],
      },
      {
        id: 'a1',
        role: 'assistant',
        parts: [
          {
            type: 'tool-list_all_posts',
            toolCallId: 'call-1',
            state: 'output-available',
            input: {},
            output: {
              posts: [
                {
                  id: '3f4229bc-e848-47fc-88b0-358c90b111b5',
                  title: 'Hidden Draft',
                  description: 'Desc',
                  status: 'draft',
                  updatedAt: '2026-11-26T00:00:00Z',
                },
              ],
            },
          },
          {
            type: 'text',
            text: '目前有 1 篇未发布草稿：Hidden Draft。\n\n![quiet-geometry](/media/b9f4e210-3c78-4a1e-8e52-1a4f7c9d2201)',
          },
        ],
      },
    ]

    mockUseChat.mockImplementation(() => ({
      messages,
      status: 'ready',
      error: undefined,
      sendMessage,
      addToolApprovalResponse,
      stop,
      setMessages,
    }))

    const { container } = render(<AgentWorkspace configured databaseConfigured model="gpt-4.1-mini" />)

    const toolTrigger = screen.getByRole('button', { name: 'List all posts & drafts' })
    expect(toolTrigger).toBeDefined()
    expect(screen.getByText(/目前有 1 篇未发布草稿/)).toBeDefined()
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/media/b9f4e210-3c78-4a1e-8e52-1a4f7c9d2201')
    expect(screen.queryByText(/3f4229bc-e848-47fc-88b0-358c90b111b5/)).toBeNull()

    fireEvent.click(toolTrigger)
    expect(screen.getByText(/3f4229bc-e848-47fc-88b0-358c90b111b5/)).toBeDefined()

    // 完成后的助手文本消息提供一键复制按钮（无负边距裁切）
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    const copyButton = screen.getByRole('button', { name: 'Copy response' })
    expect(copyButton.className).not.toContain('-mx-2')
    fireEvent.click(copyButton)
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('目前有 1 篇未发布草稿'))
  })

  it('中文环境下思考过程与首字等待状态使用双语词典文案', () => {
    const messages: AdminAgentUIMessage[] = [
      { id: 'u-r1', role: 'user', parts: [{ type: 'text', text: '帮我润色' }] },
      {
        id: 'a-r1',
        role: 'assistant',
        parts: [
          { type: 'reasoning', text: '先检查结构', state: 'done' },
          {
            type: 'tool-list_all_posts',
            toolCallId: 'call-zh-1',
            state: 'output-available',
            input: {},
            output: { posts: [] },
          },
          { type: 'text', text: '润色完成。' },
        ],
      },
      { id: 'u-r2', role: 'user', parts: [{ type: 'text', text: '再精简一点' }] },
    ]

    mockUseChat.mockImplementation(() => ({
      messages,
      status: 'submitted',
      error: undefined,
      sendMessage,
      addToolApprovalResponse,
      stop,
      setMessages,
    }))

    render(
      <I18nProvider locale="zh" preference="zh">
        <AgentWorkspace configured databaseConfigured variant="drawer" model="gpt-4.1-mini" />
      </I18nProvider>,
    )

    expect(screen.getByText('思考过程')).toBeDefined()
    expect(screen.getByRole('button', { name: '盘点文章与草稿' })).toBeDefined()
    expect(screen.getByText('正在思考…')).toBeDefined()
    expect(screen.getByRole('button', { name: '复制回答' })).toBeDefined()
  })

  it('点击 Stop 或触发 isAbort 时在对话中明确提示已中止', () => {
    const assistantMsg: AdminAgentUIMessage = {
      id: 'a-stop',
      role: 'assistant',
      parts: [{ type: 'text', text: '正在整理...' }],
    }
    let capturedOnFinish: ((event: { isAbort: boolean; message?: AdminAgentUIMessage }) => void) | undefined

    mockUseChat.mockImplementation((options?: { onFinish?: typeof capturedOnFinish }) => {
      capturedOnFinish = options?.onFinish
      return {
        messages: [assistantMsg],
        status: 'streaming',
        error: undefined,
        sendMessage,
        addToolApprovalResponse,
        stop,
        setMessages,
      }
    })

    render(<AgentWorkspace configured databaseConfigured model="gpt-4.1-mini" />)

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(stop).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Generation stopped by user.')).toBeDefined()

    act(() => {
      capturedOnFinish?.({ isAbort: true, message: assistantMsg })
    })
    expect(screen.getByText('Generation stopped by user.')).toBeDefined()
  })

  it('支持选择图片附件预览并在发送时作为 FileUIPart 提交', async () => {
    render(<AgentWorkspace configured databaseConfigured model="gpt-4.1-mini" />)

    const fileInput = screen.getByLabelText('Upload files') as HTMLInputElement
    const imageFile = new File(['png-bytes'], 'sketch.png', { type: 'image/png' })
    fireEvent.change(fileInput, { target: { files: [imageFile] } })

    await waitFor(() => {
      expect(screen.getByRole('list', { name: 'Pending attachments' })).toBeDefined()
    })
    expect(screen.getByText('sketch.png')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

    await waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith({
        text: '',
        files: [
          expect.objectContaining({
            type: 'file',
            filename: 'sketch.png',
            mediaType: 'image/png',
            url: expect.stringMatching(/^data:image\/png;base64,/),
          }),
        ],
      })
    })
  })

  it('save_post_draft 触发审批时渲染确认卡片并可批准或拒绝，保存后展示编辑器链接', () => {
    const pendingApprovalMsg: AdminAgentUIMessage = {
      id: 'a-approval',
      role: 'assistant',
      parts: [
        {
          type: 'tool-save_post_draft',
          toolCallId: 'call-save-1',
          state: 'approval-requested',
          approval: {
            id: 'apr-1',
            isAutomatic: false,
            requestReason: '准备创建新草稿「Agent Notes」',
          },
          input: {
            postId: null,
            expectedRevisionId: null,
            title: 'Agent Notes',
            description: 'Notes summary',
            body: '# Heading\n\nDraft markdown body.',
          },
        },
      ],
    }

    mockUseChat.mockImplementation(() => ({
      messages: [pendingApprovalMsg],
      status: 'ready',
      error: undefined,
      sendMessage,
      addToolApprovalResponse,
      stop,
      setMessages,
    }))

    const { rerender } = render(<AgentWorkspace configured databaseConfigured model="gpt-4.1-mini" />)

    expect(screen.getByText('Needs approval')).toBeDefined()
    expect(screen.getByText('Create new draft')).toBeDefined()
    expect(screen.getByText('Agent Notes')).toBeDefined()
    expect(screen.getByText(/Draft markdown body\./)).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Approve & save draft' }))
    expect(addToolApprovalResponse).toHaveBeenCalledWith({
      id: 'apr-1',
      approved: true,
    })

    fireEvent.click(screen.getByRole('button', { name: 'Deny' }))
    expect(addToolApprovalResponse).toHaveBeenCalledWith({
      id: 'apr-1',
      approved: false,
      reason: 'Author declined to save this draft.',
    })

    const savedMsg: AdminAgentUIMessage = {
      id: 'a-saved',
      role: 'assistant',
      parts: [
        {
          type: 'tool-save_post_draft',
          toolCallId: 'call-save-1',
          state: 'output-available',
          input: {
            postId: null,
            expectedRevisionId: null,
            title: 'Agent Notes',
            description: 'Notes summary',
            body: '# Heading\n\nDraft markdown body.',
          },
          output: {
            status: 'saved',
            action: 'created',
            draft: {
              id: '11111111-1111-4111-8111-111111111111',
              revisionId: 1,
              title: 'Agent Notes',
              description: 'Notes summary',
              updatedAt: '2026-11-26T00:00:00Z',
            },
            editorHref: '/admin/posts/11111111-1111-4111-8111-111111111111',
            historyHref: '/admin/posts/11111111-1111-4111-8111-111111111111/history',
          },
        },
      ],
    }

    mockUseChat.mockImplementation(() => ({
      messages: [savedMsg],
      status: 'ready',
      error: undefined,
      sendMessage,
      addToolApprovalResponse,
      stop,
      setMessages,
    }))

    rerender(<AgentWorkspace configured databaseConfigured model="gpt-4.1-mini" />)
    expect(screen.getByText(/Created draft · rev #1/)).toBeDefined()
    expect(screen.getByRole('link', { name: 'Open in editor' }).getAttribute('href')).toBe(
      '/admin/posts/11111111-1111-4111-8111-111111111111',
    )
    expect(screen.getByRole('link', { name: 'Revision history' }).getAttribute('href')).toBe(
      '/admin/posts/11111111-1111-4111-8111-111111111111/history',
    )
  })

  it('更新已有草稿触发审批时自动计算并展示增删行 Diff，且支持侧栏切换历史会话', async () => {
    const postId = '22222222-2222-4222-8222-222222222222'
    const updateApprovalMsg: AdminAgentUIMessage = {
      id: 'a-diff',
      role: 'assistant',
      parts: [
        {
          type: 'tool-save_post_draft',
          toolCallId: 'call-update-1',
          state: 'approval-requested',
          approval: {
            id: 'apr-diff',
            isAutomatic: false,
            requestReason: '准备更新草稿',
          },
          input: {
            postId,
            expectedRevisionId: 3,
            title: 'Updated Title',
            description: 'Summary',
            body: '# Heading\n\nUpdated paragraph.',
          },
        },
      ],
    }

    mockUseChat.mockImplementation(() => ({
      messages: [updateApprovalMsg],
      status: 'ready',
      error: undefined,
      sendMessage,
      addToolApprovalResponse,
      stop,
      setMessages,
    }))

    render(
      <AgentWorkspace
        configured
        databaseConfigured
        model="gpt-4.1-mini"
        contextPost={{
          id: postId,
          title: 'Original Title',
          description: 'Summary',
          body: '# Heading\n\nOld paragraph.',
          revisionId: 3,
        }}
        initialConversations={[
          {
            id: '33333333-3333-4333-8333-333333333333',
            title: 'Previous topic',
            postId,
            model: 'gpt-4.1-mini',
            createdAt: '2026-11-27T00:00:00Z',
            updatedAt: '2026-11-27T00:00:00Z',
            messageCount: 4,
          },
        ]}
      />,
    )

    expect(screen.getByLabelText('Draft diff preview')).toBeDefined()
    expect(screen.getByText('Old paragraph.')).toBeDefined()
    expect(screen.getByText('Updated paragraph.')).toBeDefined()
    expect(screen.getByText('+1 / -1 lines')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Show full body' }))
    expect(screen.queryByLabelText('Draft diff preview')).toBeNull()

    fireEvent.keyDown(screen.getByRole('button', { name: 'Conversation history' }), { key: 'Enter' })
    expect(screen.getByText('Previous topic')).toBeDefined()
  })

  it('模型选择器展示已启用模型并支持检索与切换（不提供用户侧刷新按钮）', () => {
    render(
      <AgentWorkspace
        configured
        databaseConfigured
        model="gpt-4.1-mini"
        models={[
          {
            id: 'm1',
            providerId: 'p1',
            providerName: 'OpenAI',
            protocol: 'openai-responses',
            modelId: 'gpt-4.1-mini',
            label: 'gpt-4.1-mini',
            isReasoning: false,
            isDefault: true,
          },
          {
            id: 'm2',
            providerId: 'p2',
            providerName: 'Anthropic',
            protocol: 'anthropic',
            modelId: 'claude-sonnet-4-5',
            label: 'Claude Sonnet 4.5',
            isReasoning: false,
            isDefault: false,
          },
        ]}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }))

    expect(screen.queryByRole('button', { name: 'Refresh models' })).toBeNull()
    expect(screen.getByRole('option', { name: /Claude Sonnet 4\.5/ })).toBeDefined()

    fireEvent.change(screen.getByPlaceholderText('Filter enabled models…'), {
      target: { value: 'Claude' },
    })

    expect(screen.queryByRole('option', { name: /gpt-4.1-mini/ })).toBeNull()
    fireEvent.click(screen.getByRole('option', { name: /Claude Sonnet 4\.5/ }))

    expect(screen.getByRole('button', { name: 'Select model' }).textContent).toContain('Claude Sonnet 4.5')
  })

  it('未配置模型时不展示顶部噪音横幅且允许探索输入与模型弹层，仅管理员在弹层内可见系统配置跳转', () => {
    const { rerender } = render(
      <AgentWorkspace configured={false} databaseConfigured mode="admin" model="" models={[]} />,
    )

    expect(screen.queryByText(/No active AI provider or model is configured/)).toBeNull()
    const input = screen.getByLabelText('Prompt') as HTMLTextAreaElement
    expect(input.disabled).toBe(false)
    fireEvent.change(input, { target: { value: '试着输入一段草稿' } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
    expect(sendMessage).not.toHaveBeenCalled()
    expect(input.value).toBe('试着输入一段草稿')

    fireEvent.click(screen.getByRole('button', { name: 'Select model' }))
    expect(
      screen.getByRole('link', { name: 'Configure providers & models' }).getAttribute('href'),
    ).toBe('/admin/settings/system')

    rerender(
      <AgentWorkspace configured={false} databaseConfigured mode="public" model="" models={[]} />,
    )
    expect(screen.queryByRole('link', { name: 'Configure providers & models' })).toBeNull()
  })

  it('抽屉模式切换历史会话时同步将加载的消息与新 id 传给 useChat，且支持在抽屉删除历史对话', async () => {
    const clearError = vi.fn()
    const loadedMessages: AdminAgentUIMessage[] = [
      { id: 'hist-u1', role: 'user', parts: [{ type: 'text', text: '旧会话提问' }] },
      { id: 'hist-a1', role: 'assistant', parts: [{ type: 'text', text: '旧会话回复' }] },
    ]
    const conversationId = '55555555-5555-4555-8555-555555555555'

    mockUseChat.mockImplementation((options?: { messages?: AdminAgentUIMessage[] }) => ({
      messages: options?.messages ?? [],
      status: 'ready',
      error: undefined,
      sendMessage,
      addToolApprovalResponse,
      stop,
      setMessages,
      clearError,
    }))

    const savedSummary = {
      id: conversationId,
      title: 'Saved drawer chat',
      postId: null,
      model: 'gpt-4.1-mini',
      createdAt: '2026-11-28T00:00:00Z',
      updatedAt: '2026-11-28T00:00:00Z',
      messageCount: 2,
    }

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'DELETE') {
        return new Response(JSON.stringify({ deleted: true, id: conversationId }), { status: 200 })
      }
      if (url.endsWith(`/conversations/${conversationId}`)) {
        return new Response(
          JSON.stringify({
            conversation: savedSummary,
            messages: loadedMessages,
            runs: [],
          }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ conversations: [savedSummary] }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)

    try {
      render(
        <AgentWorkspace
          configured
          databaseConfigured
          variant="drawer"
          model="gpt-4.1-mini"
          initialConversations={[
            {
              id: conversationId,
              title: 'Saved drawer chat',
              postId: null,
              model: 'gpt-4.1-mini',
              createdAt: '2026-11-28T00:00:00Z',
              updatedAt: '2026-11-28T00:00:00Z',
              messageCount: 2,
            },
          ]}
        />,
      )

      fireEvent.keyDown(screen.getByRole('button', { name: 'Conversation history' }), { key: 'Enter' })
      fireEvent.click(screen.getByText('Saved drawer chat'))

      await waitFor(() => {
        expect(mockUseChat).toHaveBeenLastCalledWith(
          expect.objectContaining({
            id: conversationId,
            messages: loadedMessages,
          }),
        )
      })
      expect(clearError).toHaveBeenCalled()
      expect(screen.getByText('旧会话回复')).toBeDefined()

      // 抽屉历史菜单中也可触发删除确认并调用 DELETE
      fireEvent.keyDown(screen.getByRole('button', { name: 'Conversation history' }), { key: 'Enter' })
      fireEvent.click(screen.getByRole('button', { name: 'Delete conversation Saved drawer chat' }))
      expect(screen.getByText('Delete this conversation?')).toBeDefined()
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          `/api/admin/agent/conversations/${conversationId}`,
          { method: 'DELETE' },
        )
      })
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
