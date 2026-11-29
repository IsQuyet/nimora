import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PostActions } from './post-actions'

const mockUseSession = vi.hoisted(() => vi.fn())

vi.mock('@/modules/auth/client', () => ({
  authClient: { useSession: mockUseSession },
}))

beforeEach(() => {
  mockUseSession.mockReset()
})

describe('PostActions 文章侧栏操作权限隔离', () => {
  it('普通 GitHub 登录用户与访客仅见 Copy link，绝不露出 Edit this post', () => {
    mockUseSession.mockReturnValueOnce({ data: null })
    const { rerender } = render(<PostActions postId="11111111-1111-4111-8111-111111111111" />)
    expect(screen.queryByRole('link', { name: /Edit this post/i })).toBeNull()

    mockUseSession.mockReturnValueOnce({
      data: { session: { id: 's1' }, user: { id: 'u1' }, isAdmin: false, blocked: false },
    })
    rerender(<PostActions postId="11111111-1111-4111-8111-111111111111" />)
    expect(screen.queryByRole('link', { name: /Edit this post/i })).toBeNull()
  })

  it('仅管理员可见 Edit this post 跳转链接与就地编辑按钮', () => {
    const onEnterInlineEdit = vi.fn()
    mockUseSession.mockReturnValue({
      data: { session: { id: 's1' }, user: { id: 'admin' }, isAdmin: true, blocked: false },
    })
    render(
      <PostActions
        postId="11111111-1111-4111-8111-111111111111"
        onEnterInlineEdit={onEnterInlineEdit}
      />,
    )
    expect(screen.getByRole('link', { name: /Edit this post/i }).getAttribute('href')).toBe(
      '/admin/posts/11111111-1111-4111-8111-111111111111',
    )
    fireEvent.click(screen.getByRole('button', { name: /Edit inline/i }))
    expect(onEnterInlineEdit).toHaveBeenCalledTimes(1)
  })
})
