import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LoginPage from './page'

const mocks = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  isGitHubOAuthConfigured: vi.fn(),
  isDevTerminalAuthEnabled: vi.fn(),
  ensureDevLoginChallenge: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
}))

vi.mock('@/modules/auth/server/auth', () => ({
  getAuthSession: mocks.getAuthSession,
  isGitHubOAuthConfigured: mocks.isGitHubOAuthConfigured,
}))
vi.mock('@/modules/auth/server/dev-auth', () => ({
  isDevTerminalAuthEnabled: mocks.isDevTerminalAuthEnabled,
  ensureDevLoginChallenge: mocks.ensureDevLoginChallenge,
}))
vi.mock('next/navigation', async importOriginal => ({
  ...await importOriginal<typeof import('next/navigation')>(),
  redirect: mocks.redirect,
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}))

beforeEach(() => {
  mocks.getAuthSession.mockReset().mockResolvedValue(null)
  mocks.isGitHubOAuthConfigured.mockReset().mockReturnValue(true)
  mocks.isDevTerminalAuthEnabled.mockReset().mockReturnValue(false)
  mocks.ensureDevLoginChallenge.mockReset().mockReturnValue(null)
  mocks.redirect.mockClear()
})

describe('全站登录页 /login', () => {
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
    mocks.isGitHubOAuthConfigured.mockReturnValue(false)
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

  it('已登录管理员按安全 next 参数回跳，并拒绝跨站开放重定向', async () => {
    mocks.getAuthSession.mockResolvedValue({
      session: { id: 's1' },
      user: { id: 'u1', name: 'Admin' },
      isAdmin: true,
      blocked: false,
    })

    await expect(LoginPage({ searchParams: Promise.resolve({ next: '/admin/posts' }) })).rejects.toThrow(
      'NEXT_REDIRECT:/admin/posts',
    )
    await expect(LoginPage({ searchParams: Promise.resolve({ next: '//evil.example/phish' }) })).rejects.toThrow(
      'NEXT_REDIRECT:/admin',
    )
  })
})
