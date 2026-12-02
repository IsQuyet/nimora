import { requireAdminSession } from '@/modules/auth/server/auth'
import { WritingSessionsProvider } from '@/modules/posts/ui/writing-sessions'

/**
 * 物理默认拒绝（Default-Deny）后台布局边界：
 * 所有受保护管理页位于 `(protected)` Route Group 内，进入前无条件校验管理员会话；
 * 仅 `(auth)/login` 位于该边界之外。
 */
export default async function ProtectedAdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdminSession()
  return <WritingSessionsProvider>{children}</WritingSessionsProvider>
}
