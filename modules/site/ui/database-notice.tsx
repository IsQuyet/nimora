import Link from 'next/link'
import { routes } from '@/lib/routes'

export function DatabaseNotConfiguredNotice({ context = 'public' }: { context?: 'public' | 'admin' }) {
  return (
    <section
      aria-label="Database configuration required"
      className="space-y-4 rounded-2xl border bg-card p-6 text-card-foreground"
    >
      <div className="space-y-2">
        <h1 className="text-xl font-medium">Database is not configured</h1>
        <p className="text-sm text-muted-foreground">
          {context === 'admin'
            ? 'This serverless deployment requires a PostgreSQL connection before signing in or managing content.'
            : 'This serverless deployment is missing DATABASE_URL, so posts, gallery items, and site data are unavailable until a database is connected.'}
        </p>
      </div>
      <div className="space-y-2 text-sm text-muted-foreground">
        <p>
          Set <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">DATABASE_URL</code> in your platform
          environment variables and trigger a redeploy to initialize tables and default sample content.
        </p>
        <p>
          For self-hosted deployments with persistent local storage, unset{' '}
          <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">NIMORA_DEPLOY_MODE=serverless</code> or
          run in <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">self-hosted</code> mode.
        </p>
      </div>
      {context === 'admin' && (
        <div>
          <Link href={routes.home} className="text-sm underline underline-offset-4 transition-colors hover:text-muted-foreground">
            Back to homepage
          </Link>
        </div>
      )}
    </section>
  )
}
