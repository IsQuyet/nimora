/**
 * 编辑器未保存草稿状态与全站 AI 抽屉之间的轻量实时事件桥。
 * 放在 lib/ 层避免 posts 与 agent 之间产生反向依赖。
 */

export const WRITING_DRAFT_CONTEXT_EVENT = 'nimora:writing-context-updated'

export type LiveWritingDraftContext = {
  id: string
  title: string
  description: string
  body: string
  revisionId: number | null
} | null

let currentLiveContext: LiveWritingDraftContext = null

export function publishLiveWritingContext(context: LiveWritingDraftContext) {
  currentLiveContext = context
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<LiveWritingDraftContext>(WRITING_DRAFT_CONTEXT_EVENT, {
        detail: context,
      }),
    )
  }
}

export function getCurrentLiveWritingContext(): LiveWritingDraftContext {
  return currentLiveContext
}
