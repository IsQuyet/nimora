/**
 * 编辑器当前内容与全站 AI 抽屉之间的轻量实时事件桥。
 * 放在 lib/ 层避免 posts 与 agent 之间产生反向依赖。
 */

export const WRITING_DRAFT_CONTEXT_EVENT = 'nimora:writing-context-updated'
export const AGENT_INLINE_ASK_EVENT = 'nimora:agent-inline-ask'
export const AGENT_PROPOSAL_APPLY_EVENT = 'nimora:agent-proposal-apply'
export const AGENT_SETTINGS_UPDATED_EVENT = 'nimora:agent-settings-updated'

export type LiveWritingDraftContext = {
  id: string
  title: string
  date: string | null
  body: string
  versionId: string | null
} | null

export type AgentInlineAskPayload = {
  postId: string | null
  selectedText: string
  prompt?: string
}

export type AgentProposalApplyPayload = {
  postId: string | null
  title?: string
  body: string
}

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

export function requestAgentInlineAsk(payload: AgentInlineAskPayload) {
  const trimmed = payload.selectedText.trim()
  if (!trimmed || typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent<AgentInlineAskPayload>(AGENT_INLINE_ASK_EVENT, {
      detail: {
        postId: payload.postId ?? null,
        selectedText: trimmed.slice(0, 2_000),
        prompt: payload.prompt,
      },
    }),
  )
}

/** 将用户批准的 AI 改稿结果落入当前编辑区（不自动 Push 或公开）。 */
export function applyAgentProposalToEditor(payload: AgentProposalApplyPayload) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent<AgentProposalApplyPayload>(AGENT_PROPOSAL_APPLY_EVENT, {
      detail: payload,
    }),
  )
}

export function notifyAgentSettingsUpdated() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(AGENT_SETTINGS_UPDATED_EVENT))
}
