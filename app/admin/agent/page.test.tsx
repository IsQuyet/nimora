import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminAgentPage from './page'

const getAdminAgentPageState = vi.hoisted(() => vi.fn())
vi.mock('@/modules/agent/server/agent', () => ({ getAdminAgentPageState }))

beforeEach(() => {
  getAdminAgentPageState.mockReset()
  getAdminAgentPageState.mockResolvedValue({
    configured: true,
    databaseConfigured: true,
    model: 'gpt-4.1-mini',
  })
})

describe('管理员 Agent 页面', () => {
  it('未登录时透传重定向错误，不渲染工作区', async () => {
    const denied = new Error('Redirect to sign-in')
    getAdminAgentPageState.mockRejectedValue(denied)

    await expect(AdminAgentPage()).rejects.toBe(denied)
  })

  it('登录且就绪后展示工作区与推荐开场提示', async () => {
    render(await AdminAgentPage())

    expect(screen.getByRole('heading', { name: 'Agent assistant', level: 1 })).toBeDefined()
    expect(screen.getByText('Draft-safe Author Mode')).toBeDefined()
    expect(screen.getByText('gpt-4.1-mini')).toBeDefined()
    expect(screen.getByRole('link', { name: 'Back to posts' }).getAttribute('href')).toBe('/admin')
  })

  it('缺少 OPENAI_API_KEY 时给出明确配置提示并禁用输入', async () => {
    getAdminAgentPageState.mockResolvedValue({
      configured: false,
      databaseConfigured: true,
      model: 'gpt-4.1-mini',
    })

    render(await AdminAgentPage())

    expect(screen.getByRole('status').textContent).toContain('OPENAI_API_KEY')
    expect((screen.getByLabelText('Prompt') as HTMLTextAreaElement).disabled).toBe(true)
  })
})
