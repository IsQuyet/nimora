'use client'

import type { ReactNode } from 'react'
import { I18nMessagesProvider } from './context'
import type { Locale, LocalePreference } from './locales'
import { enMessages, type Messages } from './messages/en'
import { zhMessages } from './messages/zh'

const PROVIDER_MESSAGES: Record<Locale, Messages> = {
  en: enMessages,
  zh: zhMessages,
}

/** 通用多语言 Provider（供单测及需要运行时切换 locale props 的场景使用）。 */
export function I18nProvider({
  locale,
  preference,
  children,
}: {
  locale: Locale
  preference: LocalePreference
  children: ReactNode
}) {
  return (
    <I18nMessagesProvider
      locale={locale}
      preference={preference}
      messages={PROVIDER_MESSAGES[locale]}
    >
      {children}
    </I18nMessagesProvider>
  )
}
