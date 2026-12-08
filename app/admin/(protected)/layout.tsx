import { requireAdminSession } from '@/modules/auth/server/auth'
import { WritingSessionsProvider } from '@/modules/posts/ui/writing-sessions'

/**
 * 物理默认拒绝（Default-Deny）后台布局边界：
 * 所有 `/admin/**` 页面均物理收口在 `(protected)` Route Group 内，进入前无条件校验管理员会话；
 * 登录页位于独立的顶级 `/login` 路由。
 */
export default async function ProtectedAdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdminSession()
  return <WritingSessionsProvider>{children}</WritingSessionsProvider>
}
