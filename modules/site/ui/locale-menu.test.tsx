import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '@/lib/i18n'
import { LocaleMenu } from './locale-menu'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

vi.mock('@/lib/i18n/actions', () => ({
  setLocalePreferenceAction: vi.fn(),
}))

describe('LocaleMenu 多语言切换交互', () => {
  it('页头触发按钮只展示标准 Globe 图标且不渲染地区旗帜', () => {
    const { rerender } = render(
      <I18nProvider locale="zh" preference="zh">
        <LocaleMenu />
      </I18nProvider>,
    )

    const zhTrigger = screen.getByRole('button', { name: '语言切换' })
    expect(zhTrigger.querySelector('svg.lucide-globe')).not.toBeNull()
    expect(zhTrigger.querySelector('svg.lucide-languages')).toBeNull()

    rerender(
      <I18nProvider locale="en" preference="en">
        <LocaleMenu />
      </I18nProvider>,
    )
    const enTrigger = screen.getByRole('button', { name: 'Language' })
    expect(enTrigger.querySelector('svg.lucide-globe')).not.toBeNull()
  })

  it('下拉菜单展示跟随系统与语言原生名称，且不含地区旗帜', () => {
    render(
      <I18nProvider locale="en" preference="auto">
        <LocaleMenu />
      </I18nProvider>,
    )

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Language' }), { button: 0, ctrlKey: false })
    expect(screen.getByRole('menuitemradio', { name: 'Auto (Browser)' })).toBeDefined()
    expect(screen.getByRole('menuitemradio', { name: 'English' })).toBeDefined()
    expect(screen.getByRole('menuitemradio', { name: '简体中文' })).toBeDefined()
  })
})
