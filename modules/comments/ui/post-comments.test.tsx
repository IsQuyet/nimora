import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicCommentThread } from '../model'
import { PostComments } from './post-comments'

const mocks = vi.hoisted(() => ({
  useSession: vi.fn(),
  usePathname: vi.fn(),
  createCommentAction: vi.fn(),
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
  deleteCommentAction: vi.fn(),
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
})
