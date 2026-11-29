import type { Metadata } from 'next'
import { AdminNav } from '@/components/layout/admin-nav'
import { getAdminSession } from '@/modules/auth/server/auth'
import { WritingSessionsProvider } from '@/modules/posts/ui/writing-sessions'

export const metadata: Metadata = {
  title: 'Admin',
  robots: { index: false, follow: false },
  alternates: { canonical: null },
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const adminSession = await getAdminSession()
  if (!adminSession) {
    return <>{children}</>
  }

  return (
    <WritingSessionsProvider>
      <AdminNav />
      {children}
    </WritingSessionsProvider>
  )
}
