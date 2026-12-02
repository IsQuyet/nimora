export * from './locales'
export { enMessages, type Messages } from './messages/en'
export { zhMessages } from './messages/zh'
export { I18nMessagesProvider, useI18n } from './context'
export { I18nProvider } from './provider'

import { enMessages, type Messages } from './messages/en'
import { zhMessages } from './messages/zh'
import type { Locale } from './locales'

export const MESSAGES_BY_LOCALE = {
  en: enMessages,
  zh: zhMessages,
} as const satisfies Record<Locale, Messages>

export function getMessages(locale: Locale): Messages {
  return MESSAGES_BY_LOCALE[locale]
}
