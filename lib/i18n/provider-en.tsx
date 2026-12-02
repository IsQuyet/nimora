'use client'

import type { ReactNode } from 'react'
import { I18nMessagesProvider } from './context'
import type { LocalePreference } from './locales'
import { enMessages } from './messages/en'

export function EnI18nProvider({
  preference,
  children,
}: {
  preference: LocalePreference
  children: ReactNode
}) {
  return (
    <I18nMessagesProvider locale="en" preference={preference} messages={enMessages}>
      {children}
    </I18nMessagesProvider>
  )
}
