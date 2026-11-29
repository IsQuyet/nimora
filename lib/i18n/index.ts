export * from './locales'
export { enMessages, type Messages } from './messages/en'
export { zhMessages } from './messages/zh'
export { I18nProvider, useI18n } from './context'

import { enMessages, type Messages } from './messages/en'
import { zhMessages } from './messages/zh'
import type { Locale } from './locales'

export function getMessages(locale: Locale): Messages {
  return locale === 'zh' ? zhMessages : enMessages
}
