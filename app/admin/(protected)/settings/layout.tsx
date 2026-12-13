import type { ReactNode } from 'react'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { SettingsNav } from '@/components/layout/settings-nav'
import { getMessages } from '@/lib/i18n'
import { requireAdminSession } from '@/modules/auth/server/auth'
import { getRequestLocale } from '@/modules/preferences/server/locale'

export default async function AdminSettingsLayout({ children }: { children: ReactNode }) {
  await requireAdminSession()
  const t = getMessages(await getRequestLocale())

  return (
    <Canvas>
      <main>
        <PageHeader title={t.admin.settingsTitle} />
        <SettingsNav />
        {children}
      </main>
    </Canvas>
  )
}
