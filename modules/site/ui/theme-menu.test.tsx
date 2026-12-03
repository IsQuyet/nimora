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

    // 点击预设色点后写入本地覆盖并即时更新文档属性
    fireEvent.click(screen.getByRole('button', { name: '155°' }))
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('155')
    expect(window.localStorage.getItem(ACCENT_STORAGE_KEY)).toBe(JSON.stringify({ mode: 'hue', hue: 155 }))

    // 拖动 0–360° 滑块实时更新色相
    const slider = screen.getByRole('slider', { name: '强调色色相角度' }) as HTMLInputElement
    fireEvent.change(slider, { target: { value: '35' } })
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('35')

    // 点击恢复站点默认后清空本地覆写并回退到站长默认色相 250°
    fireEvent.click(screen.getByRole('button', { name: '恢复站点默认' }))
    expect(window.localStorage.getItem(ACCENT_STORAGE_KEY)).toBeNull()
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('250')
  })
})
