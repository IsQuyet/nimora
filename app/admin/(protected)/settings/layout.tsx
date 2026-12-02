import type { ReactNode } from 'react'
import Link from 'next/link'
import { BookOpenIcon } from 'lucide-react'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { SettingsNav } from '@/components/layout/settings-nav'
import { MagneticButton } from '@/components/motion/magnetic-button'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { routes } from '@/lib/routes'
import { requireAdminSession } from '@/modules/auth/server/auth'

export default async function AdminSettingsLayout({ children }: { children: ReactNode }) {
  await requireAdminSession()
  const t = getMessages(await getRequestLocale())

  return (
    <Canvas>
      <main>
        <PageHeader
          title={t.admin.settingsTitle}
          back={{ href: routes.admin.home, label: t.admin.backToOverview }}
          actions={
            <MagneticButton asChild variant="outline">
              <Link href={routes.admin.guide}>
                <BookOpenIcon aria-hidden="true" />
                <span>{t.admin.guide}</span>
              </Link>
            </MagneticButton>
          }
        />
        <SettingsNav />
        {children}
      </main>
    </Canvas>
  )
}
