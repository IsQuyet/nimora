import { normalizeAccentTheme } from '@/lib/theme-accent'
import { getPublicAgentRuntimeStatus } from '@/modules/agent-policy/server/runtime-status'
import { SiteAgentDrawer } from '@/modules/agent/ui/site-agent-drawer'
import { requireAdminSession } from '@/modules/auth/server/auth'
import { WritingSessionsProvider } from '@/modules/posts/ui/writing-sessions'
import { PreferencesMenu } from '@/modules/preferences/ui/preferences-menu'
import { getSiteShell } from '@/modules/site/server/site'
import { AdminHeader } from '@/modules/system/ui/admin-header'

/**
 * 物理默认拒绝（Default-Deny）后台布局边界与独立后台顶栏壳：
 * 所有 `/admin/**` 页面均物理收口在 `(protected)` Route Group 内，进入前无条件校验管理员会话；
 * 登录页位于独立的顶级 `/login` 路由。
 */
export default async function ProtectedAdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdminSession()
  const { profileName, preferences } = await getSiteShell()
  const agentRuntime = await getPublicAgentRuntimeStatus()
  const siteAccent = normalizeAccentTheme(preferences.accent)

  return (
    <WritingSessionsProvider>
      <div className="flex min-h-screen flex-col">
        <AdminHeader
          siteTitle={profileName}
          user={{ name: session.user.name, image: session.user.image }}
          agentSlot={
            <SiteAgentDrawer
              databaseConfigured={agentRuntime.databaseConfigured}
              publicChatEnabled={agentRuntime.publicChatEnabled}
              publicConfigured={agentRuntime.publicConfigured}
              publicModel={agentRuntime.publicModel}
              publicModels={agentRuntime.publicModels}
            />
          }
          preferencesSlot={<PreferencesMenu defaultAccent={siteAccent} />}
        />
        <div className="flex-1">{children}</div>
      </div>
    </WritingSessionsProvider>
  )
}
