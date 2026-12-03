import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '@/lib/i18n'
import { REDUCED_MOTION_STORAGE_KEY } from '@/lib/motion-preference'
import { ACCENT_STORAGE_KEY } from '@/lib/theme-accent'
import { PreferencesMenu } from './preferences-menu'
import { NavigationDrawer } from './site-navigation'

let currentTheme = 'system'
const setTheme = vi.fn((next: string) => {
  currentTheme = next
})
const routerRefresh = vi.fn()
const setLocalePreferenceAction = vi.fn(async (_preference: string) => ({ preference: _preference }))

vi.mock('next-themes', () => ({
  useTheme: () => ({ theme: currentTheme, setTheme }),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
  usePathname: () => '/blog',
}))

vi.mock('@/lib/i18n/actions', () => ({
  setLocalePreferenceAction: (preference: string) => setLocalePreferenceAction(preference),
}))

describe('PreferencesMenu 与移动端抽屉偏好设置', () => {
  beforeEach(() => {
    currentTheme = 'system'
    setTheme.mockClear()
    routerRefresh.mockReset()
    setLocalePreferenceAction.mockClear()
    window.localStorage.clear()
    delete document.documentElement.dataset.accent
    document.documentElement.style.removeProperty('--accent-hue')
    delete document.documentElement.dataset.reducedMotion
  })

  it('桌面端收口为无角标 ⚙️ 浮层，4 项偏好按需提供重置钮且强调色支持中性/色相无损切换', async () => {
    currentTheme = 'dark'
    render(
      <I18nProvider locale="zh" preference="zh">
        <PreferencesMenu defaultAccent={{ mode: 'hue', hue: 250 }} />
      </I18nProvider>,
    )

    // 关闭状态下不挂载偏好面板 DOM，且齿轮按钮无额外圆点角标
    expect(screen.queryByRole('slider', { name: '强调色色相角度' })).toBeNull()

    const trigger = screen.getByRole('button', { name: '偏好设置' })
    expect(trigger.querySelector('svg.lucide-settings')).not.toBeNull()
    expect(trigger.querySelector('span')).toBeNull()
    fireEvent.click(trigger)

    // 1. 语言采用通栏 Select 下拉触发器，偏离默认时按需提供恢复默认按钮
    expect(screen.getByRole('combobox', { name: '语言' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: '恢复默认: 语言' }))
    await waitFor(() => {
      expect(setLocalePreferenceAction).toHaveBeenCalledWith('auto')
      expect(routerRefresh).toHaveBeenCalledTimes(1)
    })

    // 2. 明暗主题独立三态单选 + 按需恢复默认按钮
    const themeGroup = screen.getByRole('radiogroup', { name: '主题' })
    fireEvent.click(within(themeGroup).getByRole('radio', { name: '浅色' }))
    expect(setTheme).toHaveBeenCalledWith('light')
    fireEvent.click(screen.getByRole('button', { name: '恢复默认: 主题' }))
    expect(setTheme).toHaveBeenCalledWith('system')

    // 2. OKLCH 色相强调：细条颜色带调色 → 关闭开关切中性（颜色带禁用只读、模型保留色相）→ 重新开启无损还原 → 恢复站点默认
    const slider = screen.getByRole('slider', { name: '强调色色相角度' }) as HTMLInputElement
    const accentSwitch = screen.getByRole('switch', { name: '强调色' })
    expect(accentSwitch.getAttribute('aria-checked')).toBe('true')
    expect(slider.disabled).toBe(false)
    fireEvent.change(slider, { target: { value: '145' } })
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('145')
    expect(window.localStorage.getItem(ACCENT_STORAGE_KEY)).toBe(JSON.stringify({ mode: 'hue', hue: 145 }))

    fireEvent.click(accentSwitch)
    expect(accentSwitch.getAttribute('aria-checked')).toBe('false')
    expect(document.documentElement.dataset.accent).toBeUndefined()
    expect(slider.disabled).toBe(true)
    expect(window.localStorage.getItem(ACCENT_STORAGE_KEY)).toBe(JSON.stringify({ mode: 'neutral', hue: 145 }))

    fireEvent.click(accentSwitch)
    expect(accentSwitch.getAttribute('aria-checked')).toBe('true')
    expect(document.documentElement.dataset.accent).toBe('hue')
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('145')
    expect(slider.disabled).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: '恢复站点默认' }))
    expect(window.localStorage.getItem(ACCENT_STORAGE_KEY)).toBeNull()
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('250')

    // 4. 减弱动效默认态不显示重置钮，修改后出现并可一键恢复
    expect(screen.queryByRole('button', { name: '恢复默认: 减弱动效' })).toBeNull()
    const motionGroup = screen.getByRole('radiogroup', { name: '减弱动效' })
    fireEvent.click(within(motionGroup).getByRole('radio', { name: '开启' }))
    expect(window.localStorage.getItem(REDUCED_MOTION_STORAGE_KEY)).toBe('reduce')
    expect(document.documentElement.dataset.reducedMotion).toBe('reduce')

    fireEvent.click(screen.getByRole('button', { name: '恢复默认: 减弱动效' }))
    expect(window.localStorage.getItem(REDUCED_MOTION_STORAGE_KEY)).toBeNull()
    expect(document.documentElement.dataset.reducedMotion).toBeUndefined()
  })

  it('移动端左侧抽屉关闭时不挂载偏好控件，展开后在底部清晰边界区直接平铺 4 项同源控件', () => {
    render(
      <I18nProvider locale="en" preference="en">
        <NavigationDrawer title="Nimora" defaultAccent={{ mode: 'neutral' }} />
      </I18nProvider>,
    )

    expect(screen.queryByRole('region', { name: 'Preferences' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }))
    const prefSection = screen.getByRole('region', { name: 'Preferences' })
    expect(prefSection.className).toContain('border')
    expect(within(prefSection).getByRole('combobox', { name: 'Language' })).toBeDefined()
    expect(within(prefSection).getByRole('switch', { name: 'Accent color' })).toBeDefined()
    expect(within(prefSection).getByRole('slider', { name: 'Accent hue angle' })).toBeDefined()
    expect(within(prefSection).getByRole('radiogroup', { name: 'Theme' })).toBeDefined()
    expect(within(prefSection).getByRole('radiogroup', { name: 'Reduced motion' })).toBeDefined()
  })
})
