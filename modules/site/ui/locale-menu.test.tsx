import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { LocaleFlagIcon } from '@/components/icons/locale-icons'
import { I18nProvider } from '@/lib/i18n'
import { LocaleMenu } from './locale-menu'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

vi.mock('@/lib/i18n/actions', () => ({
  setLocalePreferenceAction: vi.fn(),
}))

describe('LocaleFlagIcon 与 LocaleMenu 多语言旗帜交互', () => {
  it('按语言代码渲染对应的圆形地区旗帜并在未知代码时回退地球图标', () => {
    const { container: enContainer } = render(<LocaleFlagIcon locale="en" />)
    expect(enContainer.querySelector('path[fill="#0052b4"]')).not.toBeNull()
    expect(enContainer.querySelector('path[fill="#d80027"]')).not.toBeNull()

    const { container: zhContainer } = render(<LocaleFlagIcon locale="zh" />)
    expect(zhContainer.querySelector('path[fill="#ffda44"]')).not.toBeNull()
    expect(zhContainer.querySelector('path[fill="#d80027"]')).not.toBeNull()

    const { container: autoContainer } = render(<LocaleFlagIcon locale="auto" />)
    expect(autoContainer.querySelector('svg.lucide-globe')).not.toBeNull()
  })

  it('语言切换触发按钮同时展示标准多语言图标与当前语言旗帜角标', () => {
    const { rerender } = render(
      <I18nProvider locale="zh" preference="zh">
        <LocaleMenu />
      </I18nProvider>,
    )

    const zhTrigger = screen.getByRole('button', { name: '语言切换' })
    expect(zhTrigger.querySelector('svg.lucide-languages')).not.toBeNull()
    expect(zhTrigger.querySelector('path[fill="#ffda44"]')).not.toBeNull()

    rerender(
      <I18nProvider locale="en" preference="en">
        <LocaleMenu />
      </I18nProvider>,
    )
    const enTrigger = screen.getByRole('button', { name: 'Language' })
    expect(enTrigger.querySelector('svg.lucide-languages')).not.toBeNull()
    expect(enTrigger.querySelector('path[fill="#0052b4"]')).not.toBeNull()
  })
})
