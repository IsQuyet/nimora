'use server'

import { cookies } from 'next/headers'
import { LOCALE_COOKIE_NAME, normalizeLocalePreference, type LocalePreference } from './locales'

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60

export async function setLocalePreferenceAction(preference: LocalePreference) {
  const normalized = normalizeLocalePreference(preference)
  const store = await cookies()
  if (normalized === 'auto') {
    store.delete(LOCALE_COOKIE_NAME)
  } else {
    store.set(LOCALE_COOKIE_NAME, normalized, {
      path: '/',
      maxAge: ONE_YEAR_SECONDS,
      sameSite: 'lax',
    })
  }
  return { preference: normalized }
}
