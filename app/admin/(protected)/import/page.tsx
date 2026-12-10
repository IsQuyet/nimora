import { randomUUID } from 'node:crypto'
import type { Metadata } from 'next'
import { Focus } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { requireAdminSession } from '@/modules/auth/server/auth'
import { importMarkdownAction } from '@/modules/posts/server/actions/import'
import { ImportForm } from '@/modules/posts/ui/import-form'
import { routes } from '@/lib/routes'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).posts.importTitle }
}

const example = '---\ntitle: Imported draft\n---\n\n# Markdown body\n'

export default async function ImportPage() {
  const [, locale] = await Promise.all([requireAdminSession(), getRequestLocale()])
  const t = getMessages(locale)

  return (
    <Focus>
      <main>
        <PageHeader title={t.posts.importTitle} back={{ href: routes.admin.posts, label: t.posts.backToPosts }} />
        <div className="space-y-8">
          <section className="space-y-3 text-muted-foreground">
            <p>{t.posts.importRule1}</p>
            <p>{t.posts.importRule2}</p>
            <p>{t.posts.importRule3}</p>
            <pre className="overflow-x-auto rounded-lg bg-muted p-4 text-sm text-foreground"><code>{example}</code></pre>
          </section>
          <ImportForm newPostId={randomUUID()} action={importMarkdownAction} />
        </div>
      </main>
    </Focus>
  )
}
