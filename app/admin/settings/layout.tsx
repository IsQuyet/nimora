import type { ReactNode } from 'react'
import Link from 'next/link'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { SettingsNav } from '@/components/layout/settings-nav'
import { Button } from '@/components/ui/button'
import { routes } from '@/lib/routes'
import { requireAdminSession } from '@/modules/auth/server/auth'

export default async function AdminSettingsLayout({ children }: { children: ReactNode }) {
  await requireAdminSession()

  return (
    <Canvas>
      <main>
        <PageHeader
          title="Settings"
          actions={
            <Button asChild variant="ghost" size="sm">
              <Link href={routes.admin.guide}>Guide</Link>
            </Button>
          }
        />
        <SettingsNav />
        {children}
      </main>
    </Canvas>
  )
}
