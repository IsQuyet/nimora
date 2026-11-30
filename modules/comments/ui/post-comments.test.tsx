import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '@/lib/i18n'
import type { PublicCommentThread } from '../model'
import {
  PostComments,
  PostCommentsDockTrigger,
  PostCommentsDrawer,
  PostCommentsProvider,
  PostCommentsSidebarTrigger,
  PostCommentsSummaryBar,
} from './post-comments'

const mocks = vi.hoisted(() => ({
  useSession: vi.fn(),
  usePathname: vi.fn(),
  createCommentAction: vi.fn(),
  deleteCommentAction: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: mocks.usePathname,
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))
vi.mock('@/modules/auth/client', () => ({
  authClient: { useSession: mocks.useSession },
}))
vi.mock('../server/actions/comments', () => ({
  createCommentAction: mocks.createCommentAction,
  updateOwnCommentAction: vi.fn(),
  deleteCommentAction: mocks.deleteCommentAction,
  moderateCommentAction: vi.fn(),
}))

const sampleThread: PublicCommentThread = {
  id: 'c1',
  postId: '11111111-1111-4111-8111-111111111111',
  parentId: null,
  body: 'Hello **not markdown** https://example.com',
  status: 'published',
  createdAt: '2026-11-29T10:00:00.000Z',
  updatedAt: '2026-11-29T10:00:00.000Z',
  author: { id: 'u1', name: 'Alice', image: null, isAdmin: false },
  isOwn: false,
  replies: [],
}

beforeEach(() => {
  mocks.usePathname.mockReset().mockReturnValue('/blog/11111111-1111-4111-8111-111111111111')
  mocks.useSession.mockReset().mockReturnValue({ data: null })
  mocks.createCommentAction.mockReset()
  mocks.deleteCommentAction.mockReset()
})

describe('PostComments 纯文本评论区组件', () => {
  it('未登录访客看到公开精选评论与 GitHub 登录按钮，且纯文本不做 Markdown 渲染', () => {
    render(
      <PostComments
        postId="11111111-1111-4111-8111-111111111111"
        initialThreads={[sampleThread]}
      />,
    )

    expect(screen.getByRole('button', { name: 'Sign in with GitHub' })).toBeDefined()
    expect(screen.getByText(/Hello \*\*not markdown\*\*/)).toBeDefined()
    expect(screen.getByRole('link', { name: 'https://example.com' })).toBeDefined()
  })

  it('已登录普通用户自动拉取本人 pending 评论并显示仅自己与作者可见提示', async () => {
    mocks.useSession.mockReturnValue({
      data: { session: { id: 's1' }, user: { id: 'u-member' }, isAdmin: false, blocked: false },
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            threads: [
              {
                ...sampleThread,
                id: 'c-own',
                status: 'pending',
                isOwn: true,
                body: 'My pending thought',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    )

    render(<PostComments postId="11111111-1111-4111-8111-111111111111" initialThreads={[]} />)

    await waitFor(() => {
      expect(screen.getByText('My pending thought')).toBeDefined()
      expect(screen.getByText('Visible to you & author')).toBeDefined()
    })
  })

  it('支持对二级回复点击回复并携带对应评论 parentId，同时渲染 @被回复人 标记与删除确认弹窗', async () => {
    mocks.useSession.mockReturnValue({
      data: { session: { id: 's1' }, user: { id: 'u-member' }, isAdmin: false, blocked: false },
    })
    mocks.createCommentAction.mockResolvedValue({
      status: 'ok',
      message: '已提交。',
      threads: [],
    })
    mocks.deleteCommentAction.mockResolvedValue({
      status: 'ok',
      message: '已删除。',
      threads: [],
    })

    const threadWithReply: PublicCommentThread = {
      ...sampleThread,
      replies: [
        {
          id: 'r1',
          postId: sampleThread.postId,
          parentId: sampleThread.id,
          body: 'Level 2 reply',
          status: 'published',
          createdAt: '2026-11-29T10:05:00.000Z',
          updatedAt: '2026-11-29T10:05:00.000Z',
          author: { id: 'u2', name: 'Bob', image: null, isAdmin: false },
          replyToAuthor: { id: 'u1', name: 'Alice' },
          isOwn: true,
        },
      ],
    }

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ threads: [threadWithReply] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    )

    render(
      <I18nProvider locale="zh" preference="zh">
        <PostComments postId={sampleThread.postId} initialThreads={[threadWithReply]} />
      </I18nProvider>,
    )

    expect(screen.getByText('@Alice')).toBeDefined()

    const replyButtons = screen.getAllByRole('button', { name: '回复' })
    expect(replyButtons).toHaveLength(2)
    fireEvent.click(replyButtons[1])

    const replyInput = screen.getByPlaceholderText('回复 @Bob…')
    fireEvent.change(replyInput, { target: { value: 'Follow up on Bob' } })
    fireEvent.click(screen.getByRole('button', { name: '发送回复' }))

    await waitFor(() => {
      expect(mocks.createCommentAction).toHaveBeenCalledWith({
        postId: sampleThread.postId,
        parentId: 'r1',
        body: 'Follow up on Bob',
      })
    })

    fireEvent.click(screen.getByRole('button', { name: '删除' }))
    expect(mocks.deleteCommentAction).not.toHaveBeenCalled()
    expect(screen.getByText('确认删除这条评论？')).toBeDefined()

    const confirmButtons = screen.getAllByRole('button', { name: '删除' })
    fireEvent.click(confirmButtons[confirmButtons.length - 1])

    await waitFor(() => {
      expect(mocks.deleteCommentAction).toHaveBeenCalledWith({
        id: 'r1',
        postId: sampleThread.postId,
      })
    })
  })

  it('抽屉模式在正文中展示轻量计数条，点击入口后在右侧抽屉渲染完整评论线程', () => {
    render(
      <PostCommentsProvider postId={sampleThread.postId} initialThreads={[sampleThread]}>
        <PostCommentsSidebarTrigger />
        <PostCommentsDockTrigger />
        <PostCommentsSummaryBar />
        <PostCommentsDrawer />
      </PostCommentsProvider>,
    )

    expect(screen.getByText('Discussion · 1 comment')).toBeDefined()
    expect(screen.queryByRole('region', { name: 'Comments' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'View & comment' }))

    const drawerRegion = screen.getByRole('region', { name: 'Comments' })
    expect(drawerRegion.textContent).toContain('Hello **not markdown**')
  })
})
