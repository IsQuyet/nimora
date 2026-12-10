import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider, LOCALE_COOKIE_NAME } from '@/lib/i18n'
import { REDUCED_MOTION_STORAGE_KEY } from '@/lib/motion-preference'
import { ACCENT_STORAGE_KEY } from '@/lib/theme-accent'
import { PreferencesMenu } from './preferences-menu'
import { NavigationDrawer } from '@/modules/site/ui/site-navigation'

let currentTheme = 'system'
const setTheme = vi.fn((next: string) => {
  currentTheme = next
})
const routerRefresh = vi.fn()

vi.mock('next-themes', () => ({
  useTheme: () => ({ theme: currentTheme, setTheme }),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
  usePathname: () => '/blog',
}))

function mockMatchMedia(matchesDesktop: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: matchesDesktop,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  })
}

describe('PreferencesMenu 全端统一入口与纯粹导航抽屉', () => {
  beforeEach(() => {
    currentTheme = 'system'
    setTheme.mockClear()
    routerRefresh.mockReset()
    window.localStorage.clear()
    document.cookie = `${LOCALE_COOKIE_NAME}=; path=/; max-age=0`
    delete document.documentElement.dataset.accent
    document.documentElement.style.removeProperty('--accent-hue')
    delete document.documentElement.dataset.reducedMotion
    mockMatchMedia(true)
  })

  it('桌面端通过顶栏 ⚙️ 弹出 Popover，4 项偏好按需提供重置钮，切语言直接写 Cookie 并单次刷新', async () => {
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

    // 1. 语言采用通栏 Select 下拉触发器，偏离默认时按需提供恢复默认按钮并仅触发一次 router.refresh
    expect(screen.getByRole('combobox', { name: '语言' })).toBeDefined()
    document.cookie = `${LOCALE_COOKIE_NAME}=zh; path=/`
    fireEvent.click(screen.getByRole('button', { name: '恢复默认: 语言' }))
    await waitFor(() => {
      expect(routerRefresh).toHaveBeenCalledTimes(1)
    })
    expect(document.cookie).not.toContain(`${LOCALE_COOKIE_NAME}=zh`)

    // 2. 明暗主题独立三态单选 + 按需恢复默认按钮
    const themeGroup = screen.getByRole('radiogroup', { name: '主题' })
    fireEvent.click(within(themeGroup).getByRole('radio', { name: '浅色' }))
    expect(setTheme).toHaveBeenCalledWith('light')
    fireEvent.click(screen.getByRole('button', { name: '恢复默认: 主题' }))
    expect(setTheme).toHaveBeenCalledWith('system')

    // 3. OKLCH 色相强调：细条颜色带调色 → 关闭开关切中性（颜色带禁用只读、模型保留色相）→ 重新开启无损还原 → 恢复站点默认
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
  }, 15_000)

  it('移动端通过顶栏 ⚙️ 弹出底部全宽 Sheet 展示 4 项偏好，左侧导航抽屉保持纯粹不含偏好控件', () => {
    mockMatchMedia(false)
    render(
      <I18nProvider locale="en" preference="en">
        <NavigationDrawer title="Nimora" />
        <PreferencesMenu defaultAccent={{ mode: 'neutral' }} />
      </I18nProvider>,
    )

    // 左侧抽屉打开后只展示导航链接，不混入偏好设置控件
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }))
    expect(screen.getByRole('navigation', { name: 'All sections' })).toBeDefined()
    expect(screen.queryByRole('slider', { name: 'Accent hue angle' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    // 点击顶栏齿轮从底部弹出全宽 Sheet 展示 4 项偏好
    fireEvent.click(screen.getByRole('button', { name: 'Preferences' }))
    const sheet = screen.getByRole('dialog', { name: 'Preferences' })
    expect(within(sheet).getByRole('combobox', { name: 'Language' })).toBeDefined()
    expect(within(sheet).getByRole('switch', { name: 'Accent color' })).toBeDefined()
    expect(within(sheet).getByRole('slider', { name: 'Accent hue angle' })).toBeDefined()
    expect(within(sheet).getByRole('radiogroup', { name: 'Theme' })).toBeDefined()
    expect(within(sheet).getByRole('radiogroup', { name: 'Reduced motion' })).toBeDefined()
  })
})
