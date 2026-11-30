'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { GlobeIcon, LanguagesIcon } from 'lucide-react'
import { LocaleFlagIcon } from '@/components/icons/locale-icons'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LOCALE_META, SUPPORTED_LOCALES, useI18n, type LocalePreference } from '@/lib/i18n'
import { setLocalePreferenceAction } from '@/lib/i18n/actions'

export function LocaleMenu() {
  const router = useRouter()
  const { locale, preference, t } = useI18n()
  const [pending, startTransition] = useTransition()

  function handleSelect(nextValue: string) {
    const nextPreference = nextValue as LocalePreference
    startTransition(async () => {
      await setLocalePreferenceAction(nextPreference)
      router.refresh()
    })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t.nav.language}
          aria-busy={pending}
          disabled={pending}
          className="relative"
        >
          <LanguagesIcon aria-hidden="true" />
          <LocaleFlagIcon
            locale={locale}
            className="pointer-events-none absolute right-1 bottom-1 size-3.5 ring-2 ring-background"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuRadioGroup value={preference} onValueChange={handleSelect}>
          <DropdownMenuRadioItem value="auto">
            <GlobeIcon aria-hidden="true" />
            {t.nav.localeAuto}
          </DropdownMenuRadioItem>
          {SUPPORTED_LOCALES.map(code => (
            <DropdownMenuRadioItem key={code} value={code}>
              <LocaleFlagIcon locale={code} />
              {LOCALE_META[code].nativeLabel}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
