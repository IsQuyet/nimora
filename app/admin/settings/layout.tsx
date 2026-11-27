import type { ReactNode } from 'react'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { SettingsNav } from '@/components/layout/settings-nav'

export default function AdminSettingsLayout({ children }: { children: ReactNode }) {
  return (
    <Canvas>
      <main>
        <PageHeader title="Settings" />
        <SettingsNav />
        {children}
      </main>
    </Canvas>
  )
}
