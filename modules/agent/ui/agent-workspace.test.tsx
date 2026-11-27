import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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
      name: /盘点所有文章/,
    })
    fireEvent.click(suggestion)

    expect(sendMessage).toHaveBeenCalledWith({
      text: expect.stringContaining('盘点所有文章'),
      files: undefined,
    })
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

    expect(screen.getByText('List all posts & drafts')).toBeDefined()
    expect(screen.getByText('Done')).toBeDefined()
    expect(screen.getByText(/目前有 1 篇未发布草稿/)).toBeDefined()
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/media/b9f4e210-3c78-4a1e-8e52-1a4f7c9d2201')
    expect(screen.queryByText(/3f4229bc-e848-47fc-88b0-358c90b111b5/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Details' }))
    expect(screen.getByText(/3f4229bc-e848-47fc-88b0-358c90b111b5/)).toBeDefined()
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

  it('模型选择器展示后台已启用模型并支持刷新与切换', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          configured: true,
          defaultModel: 'gpt-4.1-mini',
          models: [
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
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )

    try {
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
          ]}
        />,
      )

      fireEvent.click(screen.getByRole('button', { name: 'Select model' }))
      fireEvent.click(screen.getByRole('button', { name: 'Refresh models' }))

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith('/api/admin/agent/models', { cache: 'no-store' })
        expect(screen.getByRole('option', { name: /Claude Sonnet 4\.5/ })).toBeDefined()
      })

      fireEvent.change(screen.getByPlaceholderText('Filter enabled models…'), {
        target: { value: 'Claude' },
      })

      expect(screen.queryByRole('option', { name: /gpt-4.1-mini/ })).toBeNull()
      fireEvent.click(screen.getByRole('option', { name: /Claude Sonnet 4\.5/ }))

      expect(screen.getByRole('button', { name: 'Select model' }).textContent).toContain('Claude Sonnet 4.5')
    } finally {
      fetchSpy.mockRestore()
    }
  })
})
