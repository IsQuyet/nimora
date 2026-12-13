import { normalizeAccentTheme } from '@/lib/theme-accent'
import { getPublicAgentRuntimeStatus } from '@/modules/agent-policy/server/runtime-status'
import { SiteAgentDrawer } from '@/modules/agent/ui/site-agent-drawer'
import { getSiteShell } from '@/modules/site/server/site'
import { Footer } from '@/modules/site/ui/footer'
import { Header } from '@/modules/site/ui/header'

/**
 * 公开阅读站布局壳：仅承载首页、博客、画廊与搜索路由的页头与页脚。
 */
export default async function PublicLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const { profileName, preferences } = await getSiteShell()
  const agentRuntime = await getPublicAgentRuntimeStatus()
  const siteAccent = normalizeAccentTheme(preferences.accent)

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        title={profileName}
        defaultAccent={siteAccent}
        agentSlot={
          <SiteAgentDrawer
            databaseConfigured={agentRuntime.databaseConfigured}
            publicChatEnabled={agentRuntime.publicChatEnabled}
            publicConfigured={agentRuntime.publicConfigured}
            publicModel={agentRuntime.publicModel}
            publicModels={agentRuntime.publicModels}
          />
        }
      />
      <div className="flex-1">{children}</div>
      <Footer />
    </div>
  )
}
