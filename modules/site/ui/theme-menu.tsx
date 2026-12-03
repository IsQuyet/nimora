'use client'

import { useEffect, useMemo, useState } from 'react'
import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/lib/i18n'
import {
  ACCENT_CHANGE_EVENT,
  ACCENT_STORAGE_KEY,
  DEFAULT_PROJECT_ACCENT,
  applyAccentToDocument,
  isSameAccentTheme,
  normalizeAccentTheme,
  readLocalAccentOverride,
  saveLocalAccentOverride,
  type AccentTheme,
} from '@/lib/theme-accent'
import { cn } from '@/lib/utils'
import { AccentPaletteControls } from './accent-palette-controls'

export function ThemeMenu({
  defaultAccent = DEFAULT_PROJECT_ACCENT,
}: {
  defaultAccent?: AccentTheme
}) {
  const { theme, setTheme } = useTheme()
  const { t } = useI18n()
  const normalizedDefault = normalizeAccentTheme(defaultAccent)
  const defaultMode = normalizedDefault.mode
  const defaultHue = normalizedDefault.mode === 'hue' ? normalizedDefault.hue : -1
  const siteDefault = useMemo<AccentTheme>(
    () => (defaultMode === 'hue' ? { mode: 'hue', hue: defaultHue } : { mode: 'neutral' }),
    [defaultHue, defaultMode],
  )
  const [localOverride, setLocalOverride] = useState<AccentTheme | null>(null)

  const effectiveAccent = localOverride ?? siteDefault

  useEffect(() => {
    const sameOptional = (a: AccentTheme | null, b: AccentTheme | null) =>
      a === b || (a !== null && b !== null && isSameAccentTheme(a, b))

    const syncFromStorage = () => {
      const stored = readLocalAccentOverride()
      setLocalOverride(prev => (sameOptional(prev, stored) ? prev : stored))
      applyAccentToDocument(stored ?? siteDefault)
    }

    syncFromStorage()

    const onCustomChange = () => {
      const stored = readLocalAccentOverride()
      setLocalOverride(prev => (sameOptional(prev, stored) ? prev : stored))
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === ACCENT_STORAGE_KEY) {
        syncFromStorage()
      }
    }

    window.addEventListener(ACCENT_CHANGE_EVENT, onCustomChange)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(ACCENT_CHANGE_EVENT, onCustomChange)
      window.removeEventListener('storage', onStorage)
    }
  }, [siteDefault])

  const themes = [
    { id: 'light', label: t.nav.themeLight, icon: SunIcon },
    { id: 'dark', label: t.nav.themeDark, icon: MoonIcon },
    { id: 'system', label: t.nav.themeSystem, icon: MonitorIcon },
  ] as const

  function handleAccentChange(next: AccentTheme) {
    const nextOverride = isSameAccentTheme(next, siteDefault) ? null : next
    setLocalOverride(nextOverride)
    saveLocalAccentOverride(nextOverride, siteDefault)
  }

  function handleResetAccent() {
    setLocalOverride(null)
    saveLocalAccentOverride(null, siteDefault)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t.nav.theme} className="relative">
          <SunIcon className="dark:hidden" />
          <MoonIcon className="hidden dark:block" />
          {effectiveAccent.mode === 'hue' && (
            <span
              aria-hidden="true"
              className="absolute right-1.5 bottom-1.5 size-1.5 rounded-full bg-primary"
            />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-68 space-y-3 p-3">
        <div
          role="radiogroup"
          aria-label={t.nav.theme}
          className="grid grid-cols-3 gap-1 rounded-lg bg-muted/60 p-1"
        >
          {themes.map(({ id, label, icon: Icon }) => {
            const active = (theme ?? 'system') === id
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTheme(id)}
                className={cn(
                  'inline-flex cursor-pointer flex-col items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  active
                    ? 'bg-background font-medium text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            )
          })}
        </div>

        <DropdownMenuSeparator className="my-0" />

        <AccentPaletteControls
          compact
          value={effectiveAccent}
          onChange={handleAccentChange}
          hasOverride={localOverride !== null}
          onReset={handleResetAccent}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
