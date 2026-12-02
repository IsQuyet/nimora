'use client'

import type { ReactNode } from 'react'
import { I18nMessagesProvider } from './context'
import type { LocalePreference } from './locales'
import { zhMessages } from './messages/zh'

export function ZhI18nProvider({
  preference,
  children,
}: {
  preference: LocalePreference
  children: ReactNode
}) {
  return (
    <I18nMessagesProvider locale="zh" preference={preference} messages={zhMessages}>
      {children}
    </I18nMessagesProvider>
  )
}
