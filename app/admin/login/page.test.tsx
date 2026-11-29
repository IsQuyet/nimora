import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LoginPage from './page'

const mocks = vi.hoisted(() => ({ getAuthSession: vi.fn(), getAuthOptions: vi.fn() }))
vi.mock('@/modules/auth/server/auth', () => mocks)
vi.mock('next/navigation', async importOriginal => ({
  ...await importOriginal<typeof import('next/navigation')>(),
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}))

beforeEach(() => {
  mocks.getAuthSession.mockReset().mockResolvedValue(null)
  mocks.getAuthOptions.mockReset().mockReturnValue({})
})

describe('管理员登录提示', () => {
  it.each([
    ['access_denied', 'GitHub sign-in could not be completed. Please try signing in again.'],
    ['account_not_allowed', 'This GitHub account is not allowed to manage this site.'],
    ['internal_server_error', 'Sign-in is unavailable. Please check the server logs.'],
    ['invalid_code', 'GitHub sign-in could not be completed. Please try signing in again.'],
    ['UnexpectedFailure', 'GitHub sign-in could not be completed. Please try signing in again.'],
  ])('错误 %s 给出对应操作指引，保留 GitHub 登录入口', async (error, message) => {
    render(await LoginPage({ searchParams: Promise.resolve({ error }) }))

    expect(screen.getByRole('alert').textContent).toBe(message)
    expect(screen.getByRole('button', { name: 'Sign in with GitHub' })).toBeDefined()
    expect(screen.queryByText(error, { exact: true })).toBeNull()
  })

  it('没有错误时只显示正常登录入口', async () => {
    render(await LoginPage({ searchParams: Promise.resolve({}) }))

    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: 'Sign in with GitHub' })).toBeDefined()
  })

  it('未配置 OAuth 环境变量时展示完整 OAuth 指引与辅助工具', async () => {
    mocks.getAuthOptions.mockReturnValue(null)
    render(await LoginPage({ searchParams: Promise.resolve({}) }))

    expect(screen.getByText('Set up GitHub admin sign-in')).toBeDefined()
    const createAppLink = screen.getByRole('link', { name: /GitHub → New OAuth App/ })
    expect(createAppLink.getAttribute('href')).toBe('https://github.com/settings/applications/new')
    expect(screen.getByText('Homepage URL')).toBeDefined()
    expect(screen.getByText(/\/api\/auth\/callback\/github/)).toBeDefined()
    expect(screen.getByLabelText('GitHub username')).toBeDefined()
    expect(screen.getByText('GITHUB_CLIENT_ID')).toBeDefined()
    expect(screen.getByText('GITHUB_CLIENT_SECRET')).toBeDefined()
    expect(screen.getByText('ADMIN_GITHUB_ID')).toBeDefined()
    expect(screen.getByText('AUTH_SECRET')).toBeDefined()

    const generateButton = screen.getByRole('button', { name: 'Generate AUTH_SECRET' })
    fireEvent.click(generateButton)
    expect(screen.getByRole('button', { name: 'Regenerate AUTH_SECRET' })).toBeDefined()
  })

  it('已登录的非管理员账号展示受限说明与退出按钮，不再显示登录入口', async () => {
    mocks.getAuthSession.mockResolvedValue({
      session: { id: 's2' },
      user: { id: 'u2', name: 'Guest' },
      isAdmin: false,
      blocked: false,
    })
    render(await LoginPage({ searchParams: Promise.resolve({}) }))

    expect(screen.getByText(/Guest · Your GitHub account is signed in/)).toBeDefined()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Back to homepage' }).getAttribute('href')).toBe('/')
    expect(screen.queryByRole('button', { name: 'Sign in with GitHub' })).toBeNull()
  })
})
