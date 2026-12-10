import Link from 'next/link'
import { ArrowLeftIcon, BookOpenIcon } from 'lucide-react'
import { Canvas } from '@/components/layout/canvas'
import { Button } from '@/components/ui/button'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { routes } from '@/lib/routes'

export default async function NotFoundPage() {
  const t = getMessages(await getRequestLocale())

  return (
    <Canvas>
      <main className="flex min-h-[55vh] flex-col items-start justify-center space-y-6 py-16">
        <p className="font-mono text-sm text-muted-foreground">{t.errors.notFoundCode}</p>
        <div className="space-y-2">
          <h1 className="text-2xl font-medium tracking-tight text-foreground sm:text-3xl">
            {t.errors.notFoundTitle}
          </h1>
          <p className="max-w-lg text-base text-muted-foreground">
            {t.errors.notFoundDesc}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild>
            <Link href={routes.home}>
              <ArrowLeftIcon />
              {t.errors.backHomeBtn}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={routes.blog}>
              <BookOpenIcon />
              {t.errors.browseBlogBtn}
            </Link>
          </Button>
        </div>
      </main>
    </Canvas>
  )
}
