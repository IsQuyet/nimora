'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { BotIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import type { AgentConversationDetail, AgentConversationSummary } from '../model'
import { AgentWorkspace } from './agent-workspace'

export type PostAgentDrawerProps = {
  configured: boolean
  databaseConfigured: boolean
  model: string
  post: {
    id: string
    title: string
    description: string
    body: string
    revisionId: number | null
  }
  initialConversations: AgentConversationSummary[]
  initialDetail: AgentConversationDetail | null
}

/** 挂载在文章编辑页右侧的 Agent 助手抽屉，围绕当前草稿协同写作与审批保存。 */
export function PostAgentDrawer({
  configured,
  databaseConfigured,
  model,
  post,
  initialConversations,
  initialDetail,
}: PostAgentDrawerProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)

  function handleDraftSaved(saved: { id: string }) {
    window.dispatchEvent(new CustomEvent('nimora:draft-saved', { detail: { postId: saved.id } }))
    router.refresh()
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <BotIcon className="size-4" />
          Agent assistant
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="w-full max-w-[95vw] sm:w-[34rem] sm:max-w-[34rem]"
      >
        <SheetTitle className="px-0 pr-8">Writing assistant</SheetTitle>
        <SheetDescription className="sr-only">
          AI writing assistant scoped to this draft.
        </SheetDescription>
        <AgentWorkspace
          variant="drawer"
          configured={configured}
          databaseConfigured={databaseConfigured}
          model={model}
          contextPost={post}
          initialConversations={initialConversations}
          initialDetail={initialDetail}
          onDraftSaved={handleDraftSaved}
        />
      </SheetContent>
    </Sheet>
  )
}
