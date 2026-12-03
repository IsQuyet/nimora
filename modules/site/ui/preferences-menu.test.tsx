import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '@/lib/i18n'
import { REDUCED_MOTION_STORAGE_KEY } from '@/lib/motion-preference'
import { ACCENT_STORAGE_KEY } from '@/lib/theme-accent'
import { PreferencesMenu } from './preferences-menu'
import { NavigationDrawer } from './site-navigation'

const setTheme = vi.fn()
const routerRefresh = vi.fn()
const setLocalePreferenceAction = vi.fn(async (_preference: string) => ({ preference: _preference }))

vi.mock('next-themes', () => ({
  useTheme: () => ({ theme: 'system', setTheme }),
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
    setTheme.mockReset()
    routerRefresh.mockReset()
    setLocalePreferenceAction.mockClear()
    window.localStorage.clear()
    delete document.documentElement.dataset.accent
    document.documentElement.style.removeProperty('--accent-hue')
    delete document.documentElement.dataset.reducedMotion
  })

  it('桌面端收口为唯一 ⚙️ 浮层，内部隔离展示语言下拉、明暗主题、OKLCH 强调色与减弱动效 4 项', () => {
    render(
      <I18nProvider locale="zh" preference="auto">
        <PreferencesMenu defaultAccent={{ mode: 'hue', hue: 250 }} />
      </I18nProvider>,
    )

    // 关闭状态下不挂载偏好面板 DOM
    expect(screen.queryByRole('slider', { name: '强调色色相角度' })).toBeNull()

    const trigger = screen.getByRole('button', { name: '偏好设置' })
    expect(trigger.querySelector('svg.lucide-settings')).not.toBeNull()
    fireEvent.click(trigger)

    // 1. 语言采用单行 Select 下拉触发器（非横向双按钮）
    expect(screen.getByRole('combobox', { name: '语言切换' })).toBeDefined()

    // 2. 明暗主题独立三态单选
    const themeGroup = screen.getByRole('radiogroup', { name: '主题切换' })
    fireEvent.click(within(themeGroup).getByRole('radio', { name: '深色' }))
    expect(setTheme).toHaveBeenCalledWith('dark')

    // 3. OKLCH 强调色滑块 + 纯中性圆形钮 + 恢复站点默认
    const slider = screen.getByRole('slider', { name: '强调色色相角度' }) as HTMLInputElement
    fireEvent.change(slider, { target: { value: '145' } })
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('145')
    expect(window.localStorage.getItem(ACCENT_STORAGE_KEY)).toBe(JSON.stringify({ mode: 'hue', hue: 145 }))

    fireEvent.click(screen.getByRole('button', { name: '纯中性' }))
    expect(document.documentElement.dataset.accent).toBeUndefined()

    fireEvent.click(screen.getByRole('button', { name: '恢复站点默认' }))
    expect(window.localStorage.getItem(ACCENT_STORAGE_KEY)).toBeNull()
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('250')

    // 4. 减弱动效三态切换持久化到本地并同步文档属性
    const motionGroup = screen.getByRole('radiogroup', { name: '减弱动效' })
    fireEvent.click(within(motionGroup).getByRole('radio', { name: '开启' }))
    expect(window.localStorage.getItem(REDUCED_MOTION_STORAGE_KEY)).toBe('reduce')
    expect(document.documentElement.dataset.reducedMotion).toBe('reduce')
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
    expect(within(prefSection).getByRole('radiogroup', { name: 'Theme' })).toBeDefined()
    expect(within(prefSection).getByRole('slider', { name: 'Accent hue angle' })).toBeDefined()
    expect(within(prefSection).getByRole('radiogroup', { name: 'Reduced motion' })).toBeDefined()
  })
})
