import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RollbackFormState } from '../history'
import { RestoreForm } from './restore-form'

const action = vi.fn<(state: RollbackFormState) => Promise<RollbackFormState>>()

beforeEach(() => action.mockReset())

describe('截断式回退表单', () => {
  it('处于当前版本时禁用回退按钮，点击不会触发任何提交', () => {
    render(<RestoreForm action={action} disabled targetShortId="a1b2c3d" droppedCount={0} />)
    const btn = screen.getByRole<HTMLButtonElement>('button', { name: 'Roll back to this version' })
    expect(btn.disabled).toBe(true)
    fireEvent.click(btn)
    expect(action).not.toHaveBeenCalled()
  })

  it('点击回退先弹出不可逆二次确认框，确认后进入执行态并在冲突时显示错误提示', async () => {
    const pending = Promise.withResolvers<RollbackFormState>()
    action.mockReturnValue(pending.promise)
    render(<RestoreForm action={action} disabled={false} targetShortId="a1b2c3d" droppedCount={1} />)

    fireEvent.click(screen.getByRole('button', { name: 'Roll back to this version' }))
    expect(screen.getByText(/a1b2c3d/)).toBeDefined()
    expect(action).not.toHaveBeenCalled()

    const confirmButtons = screen.getAllByRole('button', { name: 'Roll back to this version' })
    fireEvent.click(confirmButtons[confirmButtons.length - 1])
    expect(action).toHaveBeenCalledTimes(1)

    const conflict = {
      status: 'error',
      message: 'This post changed while you were viewing history. Reload before rolling back.',
    } as const
    await act(async () => pending.resolve(conflict))
    expect((await screen.findByRole('alert')).textContent).toBe(conflict.message)
  })

  it('身份失效提供新标签重登入口并保留可再次提交状态', async () => {
    const signIn = { status: 'error', message: 'Sign in to roll back.', signInRequired: true } as const
    action.mockResolvedValueOnce(signIn)
    render(<RestoreForm action={action} disabled={false} targetShortId="a1b2c3d" droppedCount={2} />)

    fireEvent.click(screen.getByRole('button', { name: 'Roll back to this version' }))
    const confirmButtons = screen.getAllByRole('button', { name: 'Roll back to this version' })
    fireEvent.click(confirmButtons[confirmButtons.length - 1])

    const link = await screen.findByRole('link', { name: 'Sign in in a new tab' })
    expect(link.getAttribute('href')).toBe('/login')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
  })
})
