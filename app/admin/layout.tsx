import type { Metadata } from 'next'
import { AdminNav } from '@/components/layout/admin-nav'
import { WritingSessionsProvider } from '@/modules/posts/ui/writing-sessions'

export const metadata: Metadata = {
  title: 'Admin',
  robots: { index: false, follow: false },
  alternates: { canonical: null },
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <WritingSessionsProvider>
      <AdminNav />
      {children}
    </WritingSessionsProvider>
  )
}
