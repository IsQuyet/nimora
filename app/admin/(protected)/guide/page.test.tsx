import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminGuidePage from './page'

const requireAdminSession = vi.hoisted(() => vi.fn())
vi.mock('@/modules/auth/server/auth', () => ({ requireAdminSession }))

beforeEach(() => {
  requireAdminSession.mockReset().mockResolvedValue({ user: { id: 'admin-1' } })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('后台 Guide 手册页', () => {
  it('未登录时由鉴权守卫抛出重定向', async () => {
    const denied = new Error('Redirect to sign-in')
    requireAdminSession.mockRejectedValue(denied)
    await expect(AdminGuidePage()).rejects.toBe(denied)
  })

  it('渲染操作指引并支持站内查询 GitHub 数字 ID', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 98765432, login: 'octocat' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )

    render(await AdminGuidePage())

    expect(screen.getByRole('heading', { name: 'Guide', level: 1 })).toBeDefined()
    expect(screen.getByText('1. First-run checklist')).toBeDefined()
    expect(screen.getByText('2. Object storage (S3 / Cloudflare R2)')).toBeDefined()
    expect(screen.getByText('3. AI writing assistant')).toBeDefined()

    fireEvent.change(screen.getByLabelText('GitHub username'), { target: { value: 'octocat' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lookup ID' }))

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('https://api.github.com/users/octocat', expect.any(Object))
      expect(screen.getByText('98765432')).toBeDefined()
    })
  })
})
