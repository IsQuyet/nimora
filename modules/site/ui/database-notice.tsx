'use client'

import Link from 'next/link'
import { HomeIcon } from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'

export function DatabaseNotConfiguredNotice({ context = 'public' }: { context?: 'public' | 'admin' }) {
  const { t } = useI18n()
  const copy = t.databaseNotice

  return (
    <section
      aria-label={copy.ariaLabel}
      className="space-y-4 rounded-2xl border bg-card p-6 text-card-foreground"
    >
      <div className="space-y-2">
        <h1 className="text-xl font-medium">{copy.title}</h1>
        <p className="text-sm text-muted-foreground">
          {context === 'admin' ? copy.adminDescription : copy.publicDescription}
        </p>
      </div>
      <div className="space-y-2 text-sm text-muted-foreground">
        <p>
          {copy.envPrefix}{' '}
          <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">DATABASE_URL</code>{' '}
          {copy.envSuffix}
        </p>
        <p>
          {copy.selfHostedPrefix}{' '}
          <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">NIMORA_DEPLOY_MODE=serverless</code>{' '}
          {copy.selfHostedMiddle}{' '}
          <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">self-hosted</code>{' '}
          {copy.selfHostedSuffix}
        </p>
      </div>
      {context === 'admin' && (
        <div>
          <Link
            href={routes.home}
            className="inline-flex items-center gap-1.5 text-sm underline underline-offset-4 transition-colors hover:text-muted-foreground"
          >
            <HomeIcon className="size-4 shrink-0" aria-hidden="true" />
            <span>{t.admin.backToHome}</span>
          </Link>
        </div>
      )}
    </section>
  )
}
