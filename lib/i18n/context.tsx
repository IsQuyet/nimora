'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import {
  formatDate as formatLocalizedDate,
  formatDateTime as formatLocalizedDateTime,
  type Locale,
  type LocalePreference,
} from './locales'
import { enMessages, type Messages } from './messages/en'
import { zhMessages } from './messages/zh'

const CONTEXT_MESSAGES: Record<Locale, Messages> = {
  en: enMessages,
  zh: zhMessages,
}

type I18nContextValue = {
  locale: Locale
  preference: LocalePreference
  t: Messages
  formatDate: (value: string | Date, style?: 'short' | 'medium' | 'long') => string
  formatDateTime: (value: string | Date) => string
}

const DEFAULT_VALUE: I18nContextValue = {
  locale: 'en',
  preference: 'auto',
  t: enMessages,
  formatDate: (value, style) => formatLocalizedDate(value, 'en', style),
  formatDateTime: value => formatLocalizedDateTime(value, 'en'),
}

const I18nContext = createContext<I18nContextValue>(DEFAULT_VALUE)

export function I18nProvider({
  locale,
  preference,
  children,
}: {
  locale: Locale
  preference: LocalePreference
  children: ReactNode
}) {
  const value = useMemo<I18nContextValue>(() => {
    const messages = CONTEXT_MESSAGES[locale]
    return {
      locale,
      preference,
      t: messages,
      formatDate: (dateValue, style) => formatLocalizedDate(dateValue, locale, style),
      formatDateTime: dateValue => formatLocalizedDateTime(dateValue, locale),
    }
  }, [locale, preference])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext)
}
