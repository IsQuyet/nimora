import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '@/lib/i18n'
import { ACCENT_STORAGE_KEY } from '@/lib/theme-accent'
import { ThemeMenu } from './theme-menu'

const setTheme = vi.fn()

vi.mock('next-themes', () => ({
  useTheme: () => ({ theme: 'system', setTheme }),
}))

describe('ThemeMenu 外观与 OKLCH 调色板交互', () => {
  beforeEach(() => {
    setTheme.mockReset()
    window.localStorage.clear()
    delete document.documentElement.dataset.accent
    document.documentElement.style.removeProperty('--accent-hue')
  })

  it('将明暗模式与 OKLCH 强调色调色板收敛在同一个页头菜单内，支持实时调色与一键恢复站点默认', () => {
    render(
      <I18nProvider locale="zh" preference="zh">
        <ThemeMenu defaultAccent={{ mode: 'hue', hue: 250 }} />
      </I18nProvider>,
    )

    expect(document.documentElement.dataset.accent).toBe('hue')
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('250')

    fireEvent.pointerDown(screen.getByRole('button', { name: '主题切换' }), { button: 0, ctrlKey: false })

    // 明暗切换三态单选仍正常工作
    fireEvent.click(screen.getByRole('radio', { name: '深色' }))
    expect(setTheme).toHaveBeenCalledWith('dark')

    // 拖动 0–360° 滑块实时更新色相并写入本地覆盖
    const slider = screen.getByRole('slider', { name: '强调色色相角度' }) as HTMLInputElement
    fireEvent.change(slider, { target: { value: '35' } })
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('35')
    expect(window.localStorage.getItem(ACCENT_STORAGE_KEY)).toBe(JSON.stringify({ mode: 'hue', hue: 35 }))

    // 点击右侧圆形纯中性按钮一键切回纯黑白灰
    fireEvent.click(screen.getByRole('button', { name: '纯中性' }))
    expect(document.documentElement.dataset.accent).toBeUndefined()
    expect(window.localStorage.getItem(ACCENT_STORAGE_KEY)).toBe(JSON.stringify({ mode: 'neutral' }))

    // 点击恢复站点默认后清空本地覆写并回退到站长默认色相 250°
    fireEvent.click(screen.getByRole('button', { name: '恢复站点默认' }))
    expect(window.localStorage.getItem(ACCENT_STORAGE_KEY)).toBeNull()
    expect(document.documentElement.dataset.accent).toBe('hue')
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('250')
  })
})
