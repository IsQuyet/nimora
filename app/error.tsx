'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { ArrowLeftIcon, RotateCcwIcon } from 'lucide-react'
import { Canvas } from '@/components/layout/canvas'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'

export default function RootErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const { t } = useI18n()

  useEffect(() => {
    console.error('[app:error]', error)
  }, [error])

  return (
    <Canvas>
      <main className="flex min-h-[55vh] flex-col items-start justify-center space-y-6 py-16">
        <div className="space-y-2">
          <h1 className="text-2xl font-medium tracking-tight text-foreground sm:text-3xl">
            {t.errors.runtimeTitle}
          </h1>
          <p className="max-w-lg text-base text-muted-foreground">
            {t.errors.runtimeDesc}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" onClick={reset}>
            <RotateCcwIcon />
            {t.errors.retryBtn}
          </Button>
          <Button asChild variant="outline">
            <Link href={routes.home}>
              <ArrowLeftIcon />
              {t.errors.backHomeBtn}
            </Link>
          </Button>
        </div>
      </main>
    </Canvas>
  )
}
