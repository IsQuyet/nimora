import type { ReactNode } from 'react'
import { AlertTriangleIcon, InfoIcon, LightbulbIcon, MessageSquareWarningIcon, OctagonAlertIcon } from 'lucide-react'
import { ALERT_TITLES } from '../alerts'

export type AlertKind = keyof typeof ALERT_TITLES

export const ALERT_KINDS = ['note', 'tip', 'important', 'warning', 'caution'] as const

const ALERT_ICONS: Record<AlertKind, typeof InfoIcon> = {
  note: InfoIcon,
  tip: LightbulbIcon,
  important: MessageSquareWarningIcon,
  warning: AlertTriangleIcon,
  caution: OctagonAlertIcon,
}

export function alertKind(value: unknown): AlertKind {
  return ALERT_KINDS.find(kind => kind === value) ?? 'note'
}

export function AlertTitle({ kind, select, actions }: { kind: AlertKind; select?: ReactNode; actions?: ReactNode }) {
  const Icon = ALERT_ICONS[kind]
  return (
    <div contentEditable={false} className="markdown-alert-title relative select-none">
      <div className="relative flex h-5 items-center gap-1.5">
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span>{ALERT_TITLES[kind]}</span>
        {select}
      </div>
      {actions}
    </div>
  )
}
