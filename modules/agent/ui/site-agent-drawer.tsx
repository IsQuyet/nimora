'use client'

import { useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { BotIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { authClient } from '@/modules/auth/client'
import { isAdminViewer, type ViewerSessionShape } from '@/modules/auth/model'
import type { AgentModelOption, AgentProtocol } from '../model'
import { AgentWorkspace } from './agent-workspace'

const UUID_PATH_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function extractAgentPostContext(pathname: string): { postId: string; mode: 'editing' | 'reading' } | null {
  if (pathname.startsWith('/admin/posts/')) {
    const candidate = pathname.slice('/admin/posts/'.length).split('/')[0]
    if (candidate && UUID_PATH_PATTERN.test(candidate)) {
      return { postId: candidate, mode: 'editing' }
    }
  }
  if (pathname.startsWith('/blog/')) {
    const candidate = pathname.slice('/blog/'.length).split('/')[0]
    if (candidate && UUID_PATH_PATTERN.test(candidate)) {
      return { postId: candidate, mode: 'reading' }
    }
  }
  return null
}

/**
 * 挂载在全站页头右侧的 Agent 抽屉入口。
 * 当前阶段仅对已登录管理员显形（与 AdminEntry 同源）；待访客只读后端完成后移除会话判断即可全站复用。
 */
export function SiteAgentDrawer({
  configured,
  databaseConfigured,
  protocol,
  model,
  models = [],
}: {
  configured: boolean
  databaseConfigured: boolean
  protocol?: AgentProtocol
  model: string
  models?: AgentModelOption[]
}) {
  const pathname = usePathname()
  const router = useRouter()
  const session = authClient.useSession()
  const [open, setOpen] = useState(false)

  if (!isAdminViewer(session.data as ViewerSessionShape | null | undefined)) return null

  const routeContext = extractAgentPostContext(pathname)

  function handleDraftSaved(saved: { id: string }) {
    window.dispatchEvent(new CustomEvent('nimora:draft-saved', { detail: { postId: saved.id } }))
    router.refresh()
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label="Agent assistant">
          <BotIcon />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="w-full max-w-[95vw] sm:w-[34rem] sm:max-w-[34rem]"
      >
        <SheetTitle className="px-0 pr-8">Agent assistant</SheetTitle>
        <SheetDescription className="sr-only">
          AI assistant drawer scoped to the current workspace context.
        </SheetDescription>
        <AgentWorkspace
          key={routeContext?.postId ?? 'site'}
          variant="drawer"
          configured={configured}
          databaseConfigured={databaseConfigured}
          protocol={protocol}
          model={model}
          models={models}
          contextPost={routeContext ? { id: routeContext.postId } : undefined}
          onDraftSaved={handleDraftSaved}
        />
      </SheetContent>
    </Sheet>
  )
}
