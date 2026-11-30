'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { GlobeIcon, LanguagesIcon } from 'lucide-react'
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
  const { preference, t } = useI18n()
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
        >
          <LanguagesIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuRadioGroup value={preference} onValueChange={handleSelect}>
          <DropdownMenuRadioItem value="auto">
            <GlobeIcon />
            {t.nav.localeAuto}
          </DropdownMenuRadioItem>
          {SUPPORTED_LOCALES.map(code => (
            <DropdownMenuRadioItem key={code} value={code}>
              <LanguagesIcon />
              {LOCALE_META[code].nativeLabel}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
