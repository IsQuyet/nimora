import type { AgentPublicIpUsageSummary } from '@/modules/agent/model'
import type { BlockedIpSummary, ClientIpProxySettings, ManagedUserSummary } from '@/modules/auth/model'

export type AccessControlPageData = {
  users: ManagedUserSummary[]
  topPublicIps: AgentPublicIpUsageSummary[]
  blockedIps: BlockedIpSummary[]
  proxySettings: ClientIpProxySettings
  platformManagedIp: boolean
}
