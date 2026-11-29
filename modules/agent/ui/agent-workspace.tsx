'use client'

import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useChat } from '@ai-sdk/react'
import {
  DefaultChatTransport,
  getToolName,
  isToolUIPart,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  type FileUIPart,
} from 'ai'
import {
  BotIcon,
  CheckCircle2Icon,
  FileTextIcon,
  HistoryIcon,
  Loader2Icon,
  MessageSquarePlusIcon,
  PaperclipIcon,
  ShieldAlertIcon,
  Trash2Icon,
  WrenchIcon,
  XCircleIcon,
  XIcon,
} from 'lucide-react'
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from '@/components/ai-elements/conversation'
import { Message, MessageContent } from '@/components/ai-elements/message'
import {
  PromptInput,
  PromptInputBody,
  PromptInputButton,
  PromptInputFooter,
  PromptInputHeader,
  PromptInputProvider,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
  usePromptInputAttachments,
  usePromptInputController,
} from '@/components/ai-elements/prompt-input'
import { Reasoning, ReasoningContent, ReasoningTrigger } from '@/components/ai-elements/reasoning'
import { SpeechInput } from '@/components/ai-elements/speech-input'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { TooltipProvider } from '@/components/ui/tooltip'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'
import {
  ADMIN_AGENT_SUGGESTIONS,
  AGENT_TOOL_LABELS,
  PUBLIC_AGENT_SUGGESTIONS,
  type AgentAnyToolName,
  type AgentConversationDetail,
  type AgentConversationSummary,
  type AgentModelOption,
  type AgentProtocol,
  type AgentQuotaStatus,
  type SavePostDraftToolOutput,
  type SharedAgentUIMessage,
} from '../model'
import { AgentMarkdown, isSafeLocalMediaUrl } from './agent-markdown'
import { AgentModelPicker } from './agent-model-picker'
import { DraftApprovalPreview, type DraftBaseline } from './draft-diff'

const MAX_ATTACHMENTS = 4
const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'text/plain',
  'text/markdown',
  'application/json',
  'text/csv',
])
const ACCEPT_ATTRIBUTE = Array.from(ALLOWED_MIME_TYPES).join(',')

type ToolPart = Extract<SharedAgentUIMessage['parts'][number], { toolCallId: string }>
type SavedDraftOutput = Extract<SavePostDraftToolOutput, { status: 'saved' }>['draft']

export type AgentWorkspaceProps = {
  configured: boolean
  databaseConfigured: boolean
  mode?: 'admin' | 'public'
  protocol?: AgentProtocol
  model: string
  models?: AgentModelOption[]
  variant?: 'page' | 'drawer'
  contextPost?: {
    id: string
    title?: string
    description?: string
    body?: string
    revisionId?: number | null
  }
  initialConversations?: AgentConversationSummary[]
  initialDetail?: AgentConversationDetail | null
  quotaStatus?: AgentQuotaStatus | null
  onQuotaRefresh?: () => void
  onDraftSaved?: (draft: SavedDraftOutput) => void
}

function createConversationUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
    const rand = Math.floor(Math.random() * 16)
    const value = char === 'x' ? rand : (rand & 0x3) | 0x8
    return value.toString(16)
  })
}

function summarizeOutput(value: unknown): string {
  if (value === undefined || value === null) return ''
  try {
    const formatted = JSON.stringify(value, null, 2)
    return formatted.length > 1200 ? `${formatted.slice(0, 1200)}\n…` : formatted
  } catch {
    return String(value)
  }
}

function isRenderableImageFilePart(part: FileUIPart): boolean {
  if (!part.mediaType.startsWith('image/')) return false
  return part.url.startsWith('data:image/') || isSafeLocalMediaUrl(part.url)
}

function findReadDraftBaselines(messages: SharedAgentUIMessage[]): Map<string, DraftBaseline> {
  const baselines = new Map<string, DraftBaseline>()
  for (const message of messages) {
    for (const part of message.parts) {
      if (
        part.type === 'tool-read_post_draft' &&
        part.state === 'output-available' &&
        part.output &&
        typeof part.output === 'object' &&
        'found' in part.output &&
        part.output.found
      ) {
        baselines.set(part.output.id, {
          title: part.output.title,
          description: part.output.description,
          body: part.output.body,
          revisionId: part.output.revisionId,
        })
      }
    }
  }
  return baselines
}

function ToolCallCard({
  part,
  baselines,
  contextPost,
  onApprovalResponse,
  disabled,
}: {
  part: ToolPart
  baselines: ReadonlyMap<string, DraftBaseline>
  contextPost?: AgentWorkspaceProps['contextPost']
  onApprovalResponse: (args: { id: string; approved: boolean; reason?: string }) => void
  disabled: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const toolName = getToolName(part) as AgentAnyToolName
  const label = AGENT_TOOL_LABELS[toolName] ?? toolName
  const isApprovalRequested = part.state === 'approval-requested'
  const isSaveTool = part.type === 'tool-save_post_draft'

  const statusText =
    part.state === 'approval-requested'
      ? 'Needs approval'
      : part.state === 'approval-responded'
        ? 'Approval submitted'
        : part.state === 'output-available'
          ? 'Done'
          : part.state === 'output-error'
            ? 'Failed'
            : part.state === 'output-denied'
              ? 'Declined'
              : 'Running…'

  const saveInput = isSaveTool && part.input ? part.input : null
  const saveBaseline =
    saveInput?.postId && contextPost && contextPost.id === saveInput.postId
      ? {
          title: contextPost.title ?? '',
          description: contextPost.description ?? '',
          body: contextPost.body ?? '',
          revisionId: contextPost.revisionId ?? null,
        }
      : saveInput?.postId
        ? baselines.get(saveInput.postId) ?? null
        : null

  return (
    <div
      className={cn(
        'rounded-lg border px-3 py-2.5 text-xs',
        isApprovalRequested ? 'border-foreground/30 bg-muted/60' : 'bg-muted/30',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium text-foreground">
          {isApprovalRequested ? (
            <ShieldAlertIcon className="size-3.5 text-foreground" />
          ) : part.state === 'output-available' ? (
            <CheckCircle2Icon className="size-3.5 text-foreground" />
          ) : part.state === 'output-error' || part.state === 'output-denied' ? (
            <XCircleIcon className="size-3.5 text-destructive" />
          ) : (
            <Loader2Icon className="size-3.5 animate-spin text-muted-foreground" />
          )}
          <span>{label}</span>
          <span className="rounded-full border px-2 py-0.5 text-[11px] font-normal text-muted-foreground">
            {statusText}
          </span>
        </div>
        {(part.input !== undefined || part.state === 'output-available') && (
          <button
            type="button"
            onClick={() => setExpanded(prev => !prev)}
            className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {expanded ? 'Hide details' : 'Details'}
          </button>
        )}
      </div>

      {isApprovalRequested && isSaveTool && saveInput && (
        <div className="mt-3 space-y-2.5 border-t pt-2.5">
          <DraftApprovalPreview
            postId={saveInput.postId ?? null}
            expectedRevisionId={saveInput.expectedRevisionId ?? null}
            title={saveInput.title ?? ''}
            description={saveInput.description ?? ''}
            body={saveInput.body ?? ''}
            baseline={saveBaseline}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={disabled}
              onClick={() => onApprovalResponse({ id: part.approval.id, approved: true })}
            >
              Approve &amp; save draft
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={() =>
                onApprovalResponse({
                  id: part.approval.id,
                  approved: false,
                  reason: 'Author declined to save this draft.',
                })
              }
            >
              Deny
            </Button>
          </div>
        </div>
      )}

      {isSaveTool && part.state === 'output-available' && part.output.status === 'saved' && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t pt-2">
          <span className="text-muted-foreground">
            {part.output.action === 'created' ? 'Created draft' : 'Saved draft'} · rev #{part.output.draft.revisionId}
          </span>
          <div className="flex items-center gap-3">
            <Link href={routes.admin.post(part.output.draft.id)} className="font-medium text-foreground underline underline-offset-4">
              Open in editor
            </Link>
            <Link
              href={routes.admin.postHistory(part.output.draft.id)}
              className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Revision history
            </Link>
          </div>
        </div>
      )}

      {isSaveTool && part.state === 'output-available' && part.output.status !== 'saved' && (
        <p className="mt-2 border-t pt-2 text-destructive">{part.output.message}</p>
      )}

      {part.state === 'output-error' && (
        <p className="mt-1.5 text-destructive">{part.errorText}</p>
      )}

      {expanded && (
        <div className="mt-2 space-y-2 border-t pt-2">
          {part.input !== undefined && (
            <div>
              <p className="mb-1 text-[11px] font-medium text-muted-foreground">Input</p>
              <pre className="overflow-x-auto rounded bg-background/80 p-2 font-mono text-[11px] text-foreground">
                {summarizeOutput(part.input)}
              </pre>
            </div>
          )}
          {part.state === 'output-available' && (
            <div>
              <p className="mb-1 text-[11px] font-medium text-muted-foreground">Output</p>
              <pre className="overflow-x-auto rounded bg-background/80 p-2 font-mono text-[11px] text-foreground">
                {summarizeOutput(part.output)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function FileAttachmentPart({ part }: { part: FileUIPart }) {
  if (isRenderableImageFilePart(part)) {
    return (
      <figure className="space-y-1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={part.url}
          alt={part.filename ?? 'Attached image'}
          className="max-h-60 rounded-lg border bg-background/60 object-contain"
        />
        {part.filename && <figcaption className="text-xs text-muted-foreground">{part.filename}</figcaption>}
      </figure>
    )
  }

  return (
    <div className="inline-flex items-center gap-1.5 rounded-md border bg-background/80 px-2.5 py-1 text-xs text-foreground">
      <FileTextIcon className="size-3.5 text-muted-foreground" />
      <span>{part.filename || part.mediaType}</span>
    </div>
  )
}

function PendingAttachmentList() {
  const attachments = usePromptInputAttachments()
  if (attachments.files.length === 0) return null

  return (
    <PromptInputHeader>
      <ul aria-label="Pending attachments" className="flex flex-wrap gap-2">
        {attachments.files.map(file => (
          <li
            key={file.id}
            className="inline-flex items-center gap-2 rounded-lg border bg-muted/40 px-2.5 py-1.5 text-xs"
          >
            {file.mediaType?.startsWith('image/') && file.url ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={file.url}
                  alt={file.filename ?? 'Attachment preview'}
                  className="size-8 rounded object-cover"
                />
              </>
            ) : (
              <FileTextIcon className="size-4 text-muted-foreground" />
            )}
            <span className="max-w-40 truncate text-foreground">{file.filename || file.mediaType}</span>
            <button
              type="button"
              aria-label={`Remove ${file.filename || 'attachment'}`}
              onClick={() => attachments.remove(file.id)}
              className="text-muted-foreground transition-colors hover:text-foreground"
            >
              <XIcon className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </PromptInputHeader>
  )
}

function AttachFilesButton({ disabled }: { disabled: boolean }) {
  const attachments = usePromptInputAttachments()
  return (
    <PromptInputButton
      aria-label="Attach"
      disabled={disabled || attachments.files.length >= MAX_ATTACHMENTS}
      size="icon-sm"
      tooltip="Attach images or text files"
      onClick={() => attachments.openFileDialog()}
    >
      <PaperclipIcon className="size-4" />
    </PromptInputButton>
  )
}

function AgentWorkspaceInner({
  configured,
  databaseConfigured,
  mode = 'admin',
  protocol,
  model,
  models = [],
  variant = 'drawer',
  contextPost,
  initialConversations = [],
  initialDetail = null,
  quotaStatus = null,
  onQuotaRefresh,
  onDraftSaved,
}: AgentWorkspaceProps) {
  const isPublic = mode === 'public'
  const chatApi = isPublic ? routes.agentApi : routes.admin.agentApi
  const conversationsApi = isPublic ? routes.agentConversationsApi : routes.admin.agentConversationsApi
  const conversationApi = isPublic ? routes.agentConversationApi : routes.admin.agentConversationApi

  const promptController = usePromptInputController()
  const [conversations, setConversations] = useState<AgentConversationSummary[]>(initialConversations)
  const [activeConversationId, setActiveConversationId] = useState<string>(
    () => initialDetail?.conversation.id ?? createConversationUuid(),
  )
  const [selectedModel, setSelectedModel] = useState<string>(() => initialDetail?.conversation.model || model)
  const effectiveModel = selectedModel || model
  const [loadingConversation, setLoadingConversation] = useState(false)
  const [attachmentError, setAttachmentError] = useState<string | null>(null)
  const [stoppedMessageIds, setStoppedMessageIds] = useState<ReadonlySet<string>>(() => new Set())
  const [abortedWithoutMessage, setAbortedWithoutMessage] = useState(false)

  const contextPostId = contextPost?.id ?? null
  const notifiedSaveCallIdsRef = useRef<Set<string>>(new Set())

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: chatApi,
        prepareSendMessagesRequest: ({ id, messages }) => ({
          body: {
            conversationId: id,
            postId: contextPostId,
            model: effectiveModel,
            messages,
          },
        }),
      }),
    [chatApi, contextPostId, effectiveModel],
  )

  async function refreshConversationList() {
    if (!databaseConfigured) return
    try {
      const url = contextPost?.id
        ? `${conversationsApi}?postId=${encodeURIComponent(contextPost.id)}`
        : conversationsApi
      const response = await fetch(url, { cache: 'no-store' })
      if (!response.ok) return
      const payload = (await response.json()) as { conversations?: AgentConversationSummary[] }
      if (Array.isArray(payload.conversations)) {
        setConversations(payload.conversations)
      }
    } catch {
      // 静默忽略刷新失败，不打断主对话流。
    }
  }

  const { messages, status, error, sendMessage, addToolApprovalResponse, stop, setMessages } =
    useChat<SharedAgentUIMessage>({
      id: activeConversationId,
      messages: (initialDetail?.messages ?? []) as SharedAgentUIMessage[],
      transport,
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
      onFinish({ isAbort, message }) {
        if (isAbort) {
          if (message?.id) {
            setStoppedMessageIds(current => {
              const next = new Set(current)
              next.add(message.id)
              return next
            })
          } else {
            setAbortedWithoutMessage(true)
          }
        }
        if (message && onDraftSaved) {
          for (const part of message.parts) {
            if (
              part.type === 'tool-save_post_draft' &&
              part.state === 'output-available' &&
              part.output.status === 'saved' &&
              !notifiedSaveCallIdsRef.current.has(part.toolCallId)
            ) {
              notifiedSaveCallIdsRef.current.add(part.toolCallId)
              onDraftSaved(part.output.draft)
            }
          }
        }
        void refreshConversationList()
        if (isPublic) {
          onQuotaRefresh?.()
        }
      },
    })

  const isBusy = status === 'submitted' || status === 'streaming'
  const ready = configured && databaseConfigured && (!isPublic || !quotaStatus?.blocked)
  const hasComposerContent =
    Boolean(promptController.textInput.value.trim()) || promptController.attachments.files.length > 0
  const baselines = useMemo(() => findReadDraftBaselines(messages), [messages])

  async function selectConversation(id: string) {
    if (isBusy || id === activeConversationId) return
    setLoadingConversation(true)
    try {
      const response = await fetch(conversationApi(id), { cache: 'no-store' })
      if (!response.ok) return
      const detail = (await response.json()) as AgentConversationDetail
      setActiveConversationId(detail.conversation.id)
      if (detail.conversation.model) {
        setSelectedModel(detail.conversation.model)
      }
      setMessages(detail.messages as SharedAgentUIMessage[])
      setStoppedMessageIds(new Set())
      setAbortedWithoutMessage(false)
    } finally {
      setLoadingConversation(false)
    }
  }

  function startNewConversation() {
    if (isBusy) return
    setActiveConversationId(createConversationUuid())
    setMessages([])
    setStoppedMessageIds(new Set())
    setAbortedWithoutMessage(false)
    promptController.attachments.clear()
    setAttachmentError(null)
  }

  async function deleteSavedConversation(id: string) {
    if (isBusy) return
    const response = await fetch(conversationApi(id), {
      method: 'DELETE',
    })
    if (!response.ok) return
    setConversations(current => current.filter(item => item.id !== id))
    if (activeConversationId === id) {
      startNewConversation()
    }
  }

  async function submitPrompt(text: string, files: FileUIPart[]) {
    const trimmed = text.trim()
    if (!ready || isBusy || (!trimmed && files.length === 0)) return
    setAttachmentError(null)
    setAbortedWithoutMessage(false)
    await sendMessage({
      text: trimmed,
      files: files.length > 0 ? files : undefined,
    })
  }

  function handleStop() {
    const lastAssistant = [...messages].reverse().find(item => item.role === 'assistant')
    if (lastAssistant) {
      setStoppedMessageIds(current => {
        const next = new Set(current)
        next.add(lastAssistant.id)
        return next
      })
    } else {
      setAbortedWithoutMessage(true)
    }
    stop()
  }

  function handleApprovalResponse(args: { id: string; approved: boolean; reason?: string }) {
    void addToolApprovalResponse(args)
  }

  function handleSpeechTranscript(transcript: string) {
    const clean = transcript.trim()
    if (!clean) return
    const current = promptController.textInput.value
    const separator = current && !/\s$/.test(current) ? ' ' : ''
    promptController.textInput.setInput(`${current}${separator}${clean}`)
  }

  const isDrawer = variant === 'drawer'
  const suggestions = isPublic
    ? contextPost
      ? [
          `读取这篇文章（${contextPost.id}），帮我总结核心观点与结论`,
          '这篇文章涉及的背景概念或前置知识有哪些？请结合站内内容解答',
          '站内还有哪些与这篇文章主题相关的已发布内容？',
        ]
      : PUBLIC_AGENT_SUGGESTIONS
    : contextPost
      ? [
          `读取当前文章草稿（${contextPost.id}），帮我检查结构并给出精简建议`,
          '看看媒体库里有哪些现成图片适合插进当前文章，给出 Markdown 引用语法',
          `帮我润色当前文章（${contextPost.id}）的开头段落，并用 save_post_draft 提交保存审批`,
        ]
      : ADMIN_AGENT_SUGGESTIONS

  return (
    <div
      className={cn(
        isDrawer ? 'flex min-h-0 flex-1 flex-col gap-3' : 'grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]',
      )}
    >
      {!isDrawer && (
        <aside aria-label="Conversation history" className="space-y-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isBusy}
            onClick={startNewConversation}
            className="w-full justify-start"
          >
            <MessageSquarePlusIcon className="size-3.5" />
            New conversation
          </Button>
          {conversations.length > 0 ? (
            <ul aria-label="Saved conversations" className="space-y-1">
              {conversations.map(item => {
                const selected = item.id === activeConversationId
                return (
                  <li
                    key={item.id}
                    className={cn(
                      'group flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs transition-colors',
                      selected ? 'bg-muted/70 text-foreground' : 'border-transparent hover:bg-muted/40',
                    )}
                  >
                    <button
                      type="button"
                      disabled={isBusy || loadingConversation}
                      onClick={() => void selectConversation(item.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-medium">{item.title}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {item.messageCount} messages
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete conversation ${item.title}`}
                      disabled={isBusy}
                      onClick={() => void deleteSavedConversation(item.id)}
                      className="shrink-0 p-1 text-muted-foreground opacity-70 transition-opacity hover:text-destructive hover:opacity-100"
                    >
                      <Trash2Icon className="size-3.5" />
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="px-1 text-xs text-muted-foreground">
              No saved conversations yet. Send a message to create one.
            </p>
          )}
        </aside>
      )}

      <div className={cn(isDrawer ? 'flex min-h-0 flex-1 flex-col gap-3' : 'min-w-0 space-y-4')}>
        <div className="flex items-center justify-between gap-2 rounded-xl border bg-muted/40 px-3 py-1.5 text-xs">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
            {!isDrawer && (
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <BotIcon className="size-3.5" />
                {isPublic ? 'Read-Only Site Mode' : 'Draft-safe Author Mode'}
              </span>
            )}
            {!isDrawer && protocol && (
              <span>Protocol: <code className="text-foreground">{protocol}</code></span>
            )}
            {contextPost ? (
              <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                {isDrawer && <BotIcon className="size-3.5 shrink-0 text-foreground" />}
                <span>Context:</span>
                <code className="truncate text-foreground">{contextPost.title || contextPost.id.slice(0, 8)}</code>
              </span>
            ) : (
              isDrawer && (
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <BotIcon className="size-3.5" />
                  {isPublic ? 'Site assistant' : 'Site context'}
                </span>
              )
            )}
            {isPublic && quotaStatus && (
              <span className="text-[11px] text-muted-foreground">
                {quotaStatus.remainingRequests}/{quotaStatus.dailyRequestLimit} reqs ·{' '}
                {quotaStatus.remainingTokens.toLocaleString()} tokens left
              </span>
            )}
          </div>
          {isDrawer && (
            <div className="flex items-center gap-1">
              <DropdownMenu
                onOpenChange={open => {
                  if (open && conversations.length === 0) {
                    void refreshConversationList()
                  }
                }}
              >
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isBusy || loadingConversation}
                    aria-label="Conversation history"
                  >
                    <HistoryIcon className="size-3.5" />
                    History
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-64">
                  <DropdownMenuLabel>Recent conversations</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {conversations.length > 0 ? (
                    conversations.slice(0, 12).map(item => (
                      <DropdownMenuItem
                        key={item.id}
                        onSelect={() => void selectConversation(item.id)}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="min-w-0 truncate">{item.title}</span>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {item.messageCount}
                        </span>
                      </DropdownMenuItem>
                    ))
                  ) : (
                    <p className="px-2.5 py-2 text-xs text-muted-foreground">No saved conversations.</p>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              {messages.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isBusy}
                  onClick={startNewConversation}
                >
                  <MessageSquarePlusIcon className="size-3.5" />
                  New chat
                </Button>
              )}
            </div>
          )}
        </div>

        {!databaseConfigured && (
          <p role="status" className="rounded-xl border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
            Database (<code className="text-foreground">DATABASE_URL</code>) is not configured.
          </p>
        )}

        {!configured && (
          <p role="status" className="rounded-xl border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
            {isPublic ? (
              'Public AI chat is currently disabled or no public model is selected yet.'
            ) : (
              <>
                No enabled AI provider or model is configured yet.{' '}
                <Link href={routes.admin.settingsAgent} className="font-medium text-foreground underline underline-offset-4">
                  Configure in Settings → Agent
                </Link>
                .
              </>
            )}
          </p>
        )}

        <Conversation
          aria-label="Agent conversation"
          className={cn(
            'min-w-0 rounded-xl border bg-background/60',
            isDrawer ? 'min-h-0 flex-1' : 'h-[60vh] min-h-80',
          )}
        >
          <ConversationContent className={cn(isDrawer ? 'gap-4 p-3' : 'gap-6 p-4')}>
            {messages.length === 0 ? (
              <ConversationEmptyState className="gap-4 p-4 text-left items-stretch justify-start">
                <p className="text-sm font-medium text-foreground">
                  {isPublic
                    ? contextPost
                      ? 'Ask the assistant about this published article or related site content:'
                      : 'Ask the assistant about published articles, gallery items, or site profile:'
                    : contextPost
                      ? 'Ask the assistant to review this draft, suggest media, or propose edits:'
                      : 'Ask the assistant to inspect drafts, match media assets, or draft a new post for your approval:'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {suggestions.map(suggestion => (
                    <Button
                      key={suggestion}
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!ready || isBusy}
                      className="h-auto max-w-full shrink justify-start rounded-2xl whitespace-normal break-words py-2 text-left leading-snug"
                      onClick={() => void submitPrompt(suggestion, [])}
                    >
                      {suggestion}
                    </Button>
                  ))}
                </div>
              </ConversationEmptyState>
            ) : (
              messages.map((message, messageIndex) => {
                const isLastStreamingAssistant =
                  isBusy && message.role === 'assistant' && messageIndex === messages.length - 1
                const wasStopped = message.role === 'assistant' && stoppedMessageIds.has(message.id)

                return (
                  <Message key={message.id} from={message.role}>
                    <MessageContent>
                      {message.parts.map((part, index) => {
                        if (part.type === 'reasoning') {
                          return (
                            <Reasoning
                              key={`${message.id}-reasoning-${index}`}
                              isStreaming={isLastStreamingAssistant && part.state === 'streaming'}
                            >
                              <ReasoningTrigger />
                              <ReasoningContent>{part.text}</ReasoningContent>
                            </Reasoning>
                          )
                        }
                        if (part.type === 'text') {
                          if (message.role === 'assistant') {
                            return (
                              <AgentMarkdown
                                key={`${message.id}-text-${index}`}
                                source={part.text}
                                streaming={isLastStreamingAssistant}
                              />
                            )
                          }
                          return (
                            <div key={`${message.id}-text-${index}`} className="whitespace-pre-wrap leading-relaxed">
                              {part.text}
                            </div>
                          )
                        }
                        if (part.type === 'file') {
                          return <FileAttachmentPart key={`${message.id}-file-${index}`} part={part} />
                        }
                        if (isToolUIPart(part)) {
                          return (
                            <ToolCallCard
                              key={`${message.id}-${part.toolCallId}`}
                              part={part}
                              baselines={baselines}
                              contextPost={contextPost}
                              onApprovalResponse={handleApprovalResponse}
                              disabled={isBusy}
                            />
                          )
                        }
                        if (part.type === 'step-start') return null
                        return (
                          <div
                            key={`${message.id}-part-${index}`}
                            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
                          >
                            <WrenchIcon className="size-3" />
                            <span>{part.type}</span>
                          </div>
                        )
                      })}
                      {wasStopped && (
                        <p className="text-xs italic text-muted-foreground">
                          Generation stopped by user.
                        </p>
                      )}
                    </MessageContent>
                  </Message>
                )
              })
            )}
            {abortedWithoutMessage && (
              <p role="status" className="text-xs italic text-muted-foreground">
                Generation stopped by user.
              </p>
            )}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>

        {error && (
          <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            {error.message || 'Agent request failed. Check your API configuration and try again.'}
          </p>
        )}

        {attachmentError && (
          <p role="alert" className="text-xs text-destructive">
            {attachmentError}
          </p>
        )}

        <PromptInput
          accept={isPublic ? '' : ACCEPT_ATTRIBUTE}
          multiple={!isPublic}
          maxFiles={isPublic ? 0 : MAX_ATTACHMENTS}
          maxFileSize={MAX_ATTACHMENT_BYTES}
          onError={err =>
            setAttachmentError(isPublic ? 'File attachments are disabled in public mode.' : err.message)
          }
          onSubmit={async ({ text, files }) => {
            await submitPrompt(text, files)
          }}
        >
          <PendingAttachmentList />
          <PromptInputBody>
            <label htmlFor="agent-prompt" className="sr-only">
              Prompt
            </label>
            <PromptInputTextarea
              id="agent-prompt"
              disabled={!ready}
              placeholder={
                ready
                  ? isPublic
                    ? 'Ask about published posts, gallery, or projects…'
                    : 'Ask about drafts, media, or paste an image…'
                  : isPublic
                    ? 'Public assistant is unavailable right now…'
                    : 'Configure database and AI provider first…'
              }
            />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools>
              {!isPublic && <AttachFilesButton disabled={!ready || isBusy} />}
              <SpeechInput
                aria-label="Voice input"
                disabled={!ready || isBusy}
                size="icon-sm"
                variant="ghost"
                onTranscriptionChange={handleSpeechTranscript}
              />
              <AgentModelPicker
                defaultModel={model}
                selectedModel={effectiveModel}
                models={models}
                configured={configured}
                disabled={isBusy}
                onSelectModel={setSelectedModel}
              />
            </PromptInputTools>
            <PromptInputSubmit
              status={status}
              onStop={handleStop}
              disabled={!ready || (!isBusy && !hasComposerContent)}
            />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  )
}

/**
 * 管理员写作助手共享工作区（独立控制台页面与全站顶栏抽屉共用同一交互内核）。
 */
export function AgentWorkspace(props: AgentWorkspaceProps) {
  return (
    <TooltipProvider>
      <PromptInputProvider>
        <AgentWorkspaceInner {...props} />
      </PromptInputProvider>
    </TooltipProvider>
  )
}
