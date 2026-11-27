import { redirect } from 'next/navigation'
import { routes } from '@/lib/routes'

export default function AdminSettingsIndexPage() {
  redirect(routes.admin.settingsSite)
}
