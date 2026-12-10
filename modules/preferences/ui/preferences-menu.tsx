'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { SettingsIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { useI18n } from '@/lib/i18n'
import { DEFAULT_PROJECT_ACCENT, type AccentTheme } from '@/lib/theme-accent'
import { PreferencesPanel } from './preferences-panel'

const DESKTOP_MEDIA_QUERY = '(min-width: 52.5rem)'

function subscribeDesktopMedia(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {}
  }
  const query = window.matchMedia(DESKTOP_MEDIA_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function getDesktopSnapshot() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true
  }
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches
}

/**
 * 全端统一的顶栏 ⚙️ 访客偏好设置入口：
 * - 桌面端（>= md / 52.5rem）：右侧向下弹出 320px Popover 浮层；
 * - 移动端（< md）：从屏幕底部弹出全宽半屏 Sheet（含安全区留白），让左侧导航抽屉保持纯粹。
 */
export function PreferencesMenu({
  defaultAccent = DEFAULT_PROJECT_ACCENT,
}: {
  defaultAccent?: AccentTheme
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const isDesktop = useSyncExternalStore(subscribeDesktopMedia, getDesktopSnapshot, () => true)

  // 视口跨越 md（52.5rem）断点切换容器形态时自动关闭弹层，避免残留模态遮罩。
  useEffect(() => {
    if (!open || typeof window.matchMedia !== 'function') return
    const query = window.matchMedia(DESKTOP_MEDIA_QUERY)
    const onChange = () => setOpen(false)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [open])

  const triggerButton = (
    <Button variant="ghost" size="icon" aria-label={t.nav.preferences}>
      <SettingsIcon aria-hidden="true" />
    </Button>
  )

  if (isDesktop) {
    return (
      <Popover modal open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>{triggerButton}</PopoverTrigger>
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

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{triggerButton}</SheetTrigger>
      <SheetContent
        side="bottom"
        aria-label={t.nav.preferences}
        className="gap-4 overflow-y-auto px-5 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
      >
        <div aria-hidden="true" className="mx-auto h-1 w-9 shrink-0 rounded-full bg-muted" />
        <SheetTitle className="flex items-center gap-2 border-b border-border/60 px-0 pb-3 text-base font-medium">
          <SettingsIcon className="size-4 text-muted-foreground" aria-hidden="true" />
          <span>{t.nav.preferences}</span>
        </SheetTitle>
        <SheetDescription className="sr-only">{t.nav.preferences}</SheetDescription>
        {open && <PreferencesPanel defaultAccent={defaultAccent} />}
      </SheetContent>
    </Sheet>
  )
}
