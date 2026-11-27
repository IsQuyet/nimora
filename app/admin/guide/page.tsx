import type { Metadata } from 'next'
import Link from 'next/link'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { routes } from '@/lib/routes'
import { getSiteUrl } from '@/lib/server/site-config'
import { requireAdminSession } from '@/modules/auth/server/auth'
import { AdminGuide } from '@/modules/site/ui/admin-guide'

export const metadata: Metadata = { title: 'Guide' }

function resolveOriginSafely() {
  try {
    return getSiteUrl().origin
  } catch {
    return ''
  }
}

export default async function AdminGuidePage() {
  await requireAdminSession()
  const siteOrigin = resolveOriginSafely()

  return (
    <Canvas>
      <main className="space-y-8">
        <PageHeader
          title="Guide"
          description={<p>Configuration reference and setup helper tools.</p>}
          actions={
            <Button asChild variant="outline">
              <Link href={routes.admin.settingsSite}>Settings</Link>
            </Button>
          }
        />
        <AdminGuide siteOrigin={siteOrigin} />
      </main>
    </Canvas>
  )
}
