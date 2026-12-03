'use client'

import { useEffect, useState } from 'react'
import { SettingsIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useI18n } from '@/lib/i18n'
import { DEFAULT_PROJECT_ACCENT, type AccentTheme } from '@/lib/theme-accent'
import { PreferencesPanel } from './preferences-panel'

/**
 * 桌面端（>= md）顶栏唯一 ⚙️ 访客偏好设置浮层：
 * 收敛语言、明暗主题、OKLCH 强调色与减弱动效 4 项本地偏好；
 * 移动端（< md）隐藏此顶栏按钮，改由左侧导航抽屉底部的同源边界区直接平铺展示。
 */
export function PreferencesMenu({
  defaultAccent = DEFAULT_PROJECT_ACCENT,
}: {
  defaultAccent?: AccentTheme
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)

  // 视口缩窄到移动端（< md）时自动收起桌面浮层，防止残留模态锁住移动端滚动与指针。
  useEffect(() => {
    if (!open || typeof window.matchMedia !== 'function') return
    const desktopQuery = window.matchMedia('(min-width: 768px)')
    const onChange = (event: MediaQueryListEvent) => {
      if (!event.matches) setOpen(false)
    }
    desktopQuery.addEventListener('change', onChange)
    return () => desktopQuery.removeEventListener('change', onChange)
  }, [open])

  return (
    <Popover modal open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t.nav.preferences}
          className="hidden md:inline-flex"
        >
          <SettingsIcon aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={t.nav.preferences} className="w-80 space-y-4 p-4">
        <div className="flex items-center gap-2 border-b border-border/60 pb-3 text-sm font-medium text-foreground">
          <SettingsIcon className="size-4 text-muted-foreground" aria-hidden="true" />
          <span>{t.nav.preferences}</span>
        </div>
        {open && <PreferencesPanel defaultAccent={defaultAccent} />}
      </PopoverContent>
    </Popover>
  )
}
