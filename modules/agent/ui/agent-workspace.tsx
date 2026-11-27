'use client'

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react'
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
  Loader2Icon,
  MessageSquarePlusIcon,
  PaperclipIcon,
  SendIcon,
  ShieldAlertIcon,
  SquareIcon,
  Trash2Icon,
  WrenchIcon,
  XCircleIcon,
  XIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/primitives/field'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'
import {
  ADMIN_AGENT_SUGGESTIONS,
  AGENT_TOOL_LABELS,
  type AdminAgentToolName,
  type AgentProtocol,
  type AdminAgentUIMessage,
  type AgentConversationDetail,
  type AgentConversationSummary,
  type SavePostDraftToolOutput,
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

type ToolPart = Extract<AdminAgentUIMessage['parts'][number], { toolCallId: string }>
type SavedDraftOutput = Extract<SavePostDraftToolOutput, { status: 'saved' }>['draft']

export type AgentWorkspaceProps = {
  configured: boolean
  databaseConfigured: boolean
  protocol?: AgentProtocol
  model: string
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
  onDraftSaved?: (draft: SavedDraftOutput) => void
}

function createConversationUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
    const random = Math.floor(Math.random() * 16)
    const value = char === 'x' ? random : (random & 0x3) | 0x8
    return value.toString(16)
  })
}

function formatToolLabel(name: string): string {
  return name in AGENT_TOOL_LABELS
    ? AGENT_TOOL_LABELS[name as AdminAgentToolName]
    : name
}

function summarizeOutput(output: unknown): string {
  if (typeof output === 'string') return output
  try {
    const serialized = JSON.stringify(output, null, 2)
    return serialized.length > 1400 ? `${serialized.slice(0, 1400)}\n...` : serialized
  } catch {
    return String(output)
  }
}

function isRenderableImageFilePart(part: FileUIPart): boolean {
  if (!part.mediaType.startsWith('image/')) return false
  return part.url.startsWith('data:image/') || isSafeLocalMediaUrl(part.url)
}

function resolveAttachmentMediaType(file: File): string {
  if (file.type && ALLOWED_MIME_TYPES.has(file.type)) return file.type
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'text/markdown'
  if (lower.endsWith('.txt')) return 'text/plain'
  if (lower.endsWith('.json')) return 'application/json'
  if (lower.endsWith('.csv')) return 'text/csv'
  return file.type
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('Could not read file as data URL.'))
      }
    }
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file.'))
    reader.readAsDataURL(file)
  })
}

function findReadDraftBaselines(messages: ReadonlyArray<AdminAgentUIMessage>): Map<string, DraftBaseline> {
  const map = new Map<string, DraftBaseline>()
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type === 'tool-read_post_draft' && part.state === 'output-available' && part.output.found) {
        map.set(part.output.id, {
          title: part.output.title,
          description: part.output.description,
          body: part.output.body,
          revisionId: part.output.revisionId,
        })
      }
    }
  }
  return map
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
  const toolName = getToolName(part)
  const label = formatToolLabel(toolName)

  const stateBadge = (() => {
    switch (part.state) {
      case 'input-streaming':
      case 'input-available':
        return (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Loader2Icon className="size-3.5 animate-spin" />
            Running
          </span>
        )
      case 'output-available':
        return (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <CheckCircle2Icon className="size-3.5" />
            Done
          </span>
        )
      case 'output-error':
        return (
          <span className="inline-flex items-center gap-1 text-xs text-destructive">
            <XCircleIcon className="size-3.5" />
            Error
          </span>
        )
      case 'approval-requested':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-foreground">
            <ShieldAlertIcon className="size-3.5" />
            Needs approval
          </span>
        )
      case 'approval-responded':
        return (
          <span className="text-xs text-muted-foreground">
            {part.approval.approved ? 'Approved — saving…' : 'Denied'}
          </span>
        )
      case 'output-denied':
        return <span className="text-xs text-destructive">Denied</span>
    }
  })()

  const baseline =
    part.type === 'tool-save_post_draft' && part.input?.postId
      ? baselines.get(part.input.postId) ??
        (contextPost && contextPost.id === part.input.postId && contextPost.body !== undefined
          ? {
              title: contextPost.title ?? '',
              description: contextPost.description ?? '',
              body: contextPost.body,
              revisionId: contextPost.revisionId,
            }
          : null)
      : null

  return (
    <div className="rounded-lg border bg-muted/40 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
          <WrenchIcon className="size-3.5 text-muted-foreground" />
          {label}
          <code className="font-mono text-[11px] text-muted-foreground">{toolName}</code>
        </span>
        <div className="flex items-center gap-2">
          {stateBadge}
          {(part.state === 'output-available' || part.state === 'input-available') && (
            <button
              type="button"
              onClick={() => setExpanded(current => !current)}
              className="text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
            >
              {expanded ? 'Hide details' : 'Details'}
            </button>
          )}
        </div>
      </div>

      {part.state === 'approval-requested' && !part.approval.isAutomatic && (
        <div className="mt-2 space-y-2 border-t pt-2">
          {part.approval.requestReason && (
            <p className="text-foreground">{part.approval.requestReason}</p>
          )}
          {part.type === 'tool-save_post_draft' && part.input ? (
            <DraftApprovalPreview
              postId={part.input.postId}
              expectedRevisionId={part.input.expectedRevisionId}
              title={part.input.title}
              description={part.input.description}
              body={part.input.body}
              baseline={baseline}
            />
          ) : (
            part.input !== undefined && (
              <pre className="overflow-x-auto rounded bg-background/80 p-2 font-mono text-[11px] text-foreground">
                {summarizeOutput(part.input)}
              </pre>
            )
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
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

      {part.state === 'output-denied' && (
        <p className="mt-1.5 text-muted-foreground">
          Action cancelled by author — draft was not modified.
          {part.approval.reason ? ` (${part.approval.reason})` : ''}
        </p>
      )}

      {part.state === 'output-available' && part.type === 'tool-save_post_draft' && (
        <div className="mt-2 border-t pt-2">
          {part.output.status === 'saved' ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-foreground">
                {part.output.action === 'created' ? 'Created draft' : 'Updated draft'} · rev #
                {part.output.draft.revisionId}
              </span>
              <div className="flex items-center gap-3">
                <Link
                  href={part.output.editorHref as never}
                  className="font-medium text-foreground underline underline-offset-4"
                >
                  Open in editor
                </Link>
                <Link
                  href={part.output.historyHref as never}
                  className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
                >
                  Revision history
                </Link>
              </div>
            </div>
          ) : (
            <p className="text-destructive">{part.output.message}</p>
          )}
        </div>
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

export function AgentWorkspace({
  configured,
  databaseConfigured,
  protocol,
  model,
  variant = 'page',
  contextPost,
  initialConversations = [],
  initialDetail = null,
  onDraftSaved,
}: AgentWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const [conversations, setConversations] = useState<AgentConversationSummary[]>(initialConversations)
  const [activeConversationId, setActiveConversationId] = useState<string>(
    () => initialDetail?.conversation.id ?? createConversationUuid(),
  )
  const [selectedModel, setSelectedModel] = useState<string>(() => initialDetail?.conversation.model || model)
  const [loadingConversation, setLoadingConversation] = useState(false)
  const [input, setInput] = useState('')
  const [attachments, setAttachments] = useState<FileUIPart[]>([])
  const [attachmentError, setAttachmentError] = useState<string | null>(null)
  const [stoppedMessageIds, setStoppedMessageIds] = useState<ReadonlySet<string>>(() => new Set())
  const [abortedWithoutMessage, setAbortedWithoutMessage] = useState(false)

  const contextPostId = contextPost?.id ?? null
  const notifiedSaveCallIdsRef = useRef<Set<string>>(new Set())

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: routes.admin.agentApi,
        prepareSendMessagesRequest: ({ id, messages }) => ({
          body: {
            conversationId: id,
            postId: contextPostId,
            model: selectedModel,
            messages,
          },
        }),
      }),
    [contextPostId, selectedModel],
  )

  async function refreshConversationList() {
    if (!databaseConfigured) return
    try {
      const url = contextPost?.id
        ? `${routes.admin.agentConversationsApi}?postId=${encodeURIComponent(contextPost.id)}`
        : routes.admin.agentConversationsApi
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
    useChat<AdminAgentUIMessage>({
      id: activeConversationId,
      messages: initialDetail?.messages ?? [],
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
      },
    })

  const isBusy = status === 'submitted' || status === 'streaming'
  const ready = configured && databaseConfigured
  const canSend = ready && !isBusy && (Boolean(input.trim()) || attachments.length > 0)
  const baselines = useMemo(() => findReadDraftBaselines(messages), [messages])

  useEffect(() => {
    if (messages.length === 0) return
    messagesEndRef.current?.scrollIntoView?.({ block: 'end', behavior: isBusy ? 'auto' : 'smooth' })
  }, [messages, isBusy])

  async function selectConversation(id: string) {
    if (isBusy || id === activeConversationId) return
    setLoadingConversation(true)
    try {
      const response = await fetch(routes.admin.agentConversationApi(id), { cache: 'no-store' })
      if (!response.ok) return
      const detail = (await response.json()) as AgentConversationDetail
      setActiveConversationId(detail.conversation.id)
      if (detail.conversation.model) {
        setSelectedModel(detail.conversation.model)
      }
      setMessages(detail.messages)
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
    setAttachments([])
    setAttachmentError(null)
  }

  async function deleteSavedConversation(id: string) {
    if (isBusy) return
    const response = await fetch(routes.admin.agentConversationApi(id), {
      method: 'DELETE',
    })
    if (!response.ok) return
    setConversations(current => current.filter(item => item.id !== id))
    if (activeConversationId === id) {
      startNewConversation()
    }
  }

  async function addFiles(fileList: FileList | File[]) {
    const incoming = Array.from(fileList)
    if (incoming.length === 0) return

    setAttachmentError(null)
    const remainingSlots = MAX_ATTACHMENTS - attachments.length
    if (remainingSlots <= 0) {
      setAttachmentError(`At most ${MAX_ATTACHMENTS} attachments per message.`)
      return
    }

    const accepted: FileUIPart[] = []
    for (const file of incoming.slice(0, remainingSlots)) {
      const mediaType = resolveAttachmentMediaType(file)
      if (!ALLOWED_MIME_TYPES.has(mediaType)) {
        setAttachmentError(
          `Unsupported file type: ${file.name || mediaType || 'unknown'}. Allowed: images, .md, .txt, .json, .csv.`,
        )
        continue
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setAttachmentError(`"${file.name}" exceeds the ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MiB attachment limit.`)
        continue
      }
      try {
        const url = await readFileAsDataUrl(file)
        accepted.push({
          type: 'file',
          filename: file.name || undefined,
          mediaType,
          url,
        })
      } catch {
        setAttachmentError(`Could not read "${file.name}".`)
      }
    }

    if (incoming.length > remainingSlots) {
      setAttachmentError(`At most ${MAX_ATTACHMENTS} attachments per message. Extra files were skipped.`)
    }
    if (accepted.length > 0) {
      setAttachments(current => [...current, ...accepted])
    }
  }

  function handleFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files) {
      void addFiles(event.target.files)
    }
    event.target.value = ''
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const pastedFiles = Array.from(event.clipboardData.files)
    if (pastedFiles.length === 0) return
    event.preventDefault()
    void addFiles(pastedFiles)
  }

  async function submitPrompt(rawText: string, files: FileUIPart[] = attachments) {
    const trimmed = rawText.trim()
    if ((!trimmed && files.length === 0) || isBusy || !ready) return
    setInput('')
    setAttachments([])
    setAttachmentError(null)
    setAbortedWithoutMessage(false)
    await sendMessage({
      text: trimmed,
      files: files.length > 0 ? files : undefined,
    })
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void submitPrompt(input, attachments)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void submitPrompt(input, attachments)
    }
  }

  function handleStop() {
    const lastMessage = messages[messages.length - 1]
    if (lastMessage?.role === 'assistant') {
      setStoppedMessageIds(current => {
        const next = new Set(current)
        next.add(lastMessage.id)
        return next
      })
    } else {
      setAbortedWithoutMessage(true)
    }
    void stop()
  }

  function handleApprovalResponse(args: { id: string; approved: boolean; reason?: string }) {
    void addToolApprovalResponse(args)
  }

  const isDrawer = variant === 'drawer'
  const suggestions = contextPost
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
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <BotIcon className="size-3.5" />
              Draft-safe Author Mode
            </span>
            <AgentModelPicker
              defaultModel={model}
              selectedModel={selectedModel}
              configured={configured}
              disabled={isBusy}
              onSelectModel={setSelectedModel}
            />
            {protocol && (
              <span>Protocol: <code className="text-foreground">{protocol}</code></span>
            )}
            {contextPost ? (
              <span className="truncate">
                Context: <code className="text-foreground">{contextPost.title || contextPost.id.slice(0, 8)}</code>
              </span>
            ) : (
              <span>Tools: 7 scoped tools</span>
            )}
          </div>
          {isDrawer && messages.length > 0 && (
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

        {!databaseConfigured && (
          <p role="status" className="rounded-xl border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
            Database (<code className="text-foreground">DATABASE_URL</code>) is not configured.
          </p>
        )}

        {!configured && (
          <p role="status" className="rounded-xl border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
            Missing <code className="text-foreground">AI_API_KEY</code> in server environment. Configure it in <code className="text-foreground">.env.local</code> to talk to the assistant.
          </p>
        )}

        <section
          aria-label="Agent conversation"
          className={cn(
            'min-w-0 space-y-4 overflow-y-auto pr-1',
            isDrawer ? 'min-h-0 flex-1' : 'max-h-[60vh] min-h-72',
          )}
        >
          {messages.length === 0 ? (
            <div className="rounded-xl border border-dashed p-5">
              <p className="text-sm font-medium text-foreground">
                {contextPost
                  ? 'Ask the assistant to review this draft, suggest media, or propose edits:'
                  : 'Ask the assistant to inspect drafts, match media assets, or draft a new post for your approval:'}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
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
            </div>
          ) : (
            <ul aria-label="Messages" className="space-y-4">
              {messages.map((message, messageIndex) => {
                const isLastStreamingAssistant =
                  isBusy && message.role === 'assistant' && messageIndex === messages.length - 1
                const wasStopped = message.role === 'assistant' && stoppedMessageIds.has(message.id)
                return (
                  <li
                    key={message.id}
                    className={
                      message.role === 'user'
                        ? 'ml-auto max-w-2xl rounded-xl border bg-muted/60 px-4 py-3'
                        : 'rounded-xl border bg-card px-4 py-4'
                    }
                  >
                    <p className="mb-2 text-xs font-medium text-muted-foreground">
                      {message.role === 'user' ? 'You' : 'Nimora Assistant'}
                    </p>
                    <div className="space-y-3">
                      {message.parts.map((part, index) => {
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
                            <div key={`${message.id}-text-${index}`} className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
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
                        if (part.type === 'step-start' && index > 0) {
                          return <hr key={`${message.id}-step-${index}`} className="border-border" />
                        }
                        return null
                      })}
                    </div>
                    {wasStopped && (
                      <p role="status" className="mt-3 border-t pt-2 text-xs text-muted-foreground">
                        Generation stopped by user.
                      </p>
                    )}
                  </li>
                )
              })}
            </ul>
          )}

          {abortedWithoutMessage && (
            <p role="status" className="rounded-xl border bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
              Generation stopped by user before a reply started.
            </p>
          )}

          {error && (
            <p role="alert" className="rounded-xl border border-destructive/40 bg-muted/40 px-4 py-3 text-sm text-destructive">
              {error.message || 'The assistant request failed. Check server logs or proxy configuration.'}
            </p>
          )}
          <div ref={messagesEndRef} />
        </section>

        <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border bg-card p-3.5">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPT_ATTRIBUTE}
            aria-label="Attach files"
            className="sr-only"
            onChange={handleFileInputChange}
          />

          {attachments.length > 0 && (
            <ul aria-label="Pending attachments" className="flex flex-wrap gap-2">
              {attachments.map((file, index) => (
                <li
                  key={`${file.filename ?? 'file'}-${index}`}
                  className="flex items-center gap-2 rounded-lg border bg-muted/40 px-2.5 py-1.5 text-xs"
                >
                  {file.mediaType.startsWith('image/') ? (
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
                    onClick={() => setAttachments(current => current.filter((_, itemIndex) => itemIndex !== index))}
                    className="text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {attachmentError && (
            <p role="alert" className="text-xs text-destructive">
              {attachmentError}
            </p>
          )}

          <label htmlFor="agent-prompt" className="sr-only">
            Prompt
          </label>
          <Textarea
            id="agent-prompt"
            rows={isDrawer ? 2 : 3}
            value={input}
            disabled={!ready}
            placeholder={
              ready
                ? 'Ask about drafts, media, or paste an image… (Enter to send, Shift+Enter for newline)'
                : 'Configure database and AI_API_KEY first…'
            }
            onChange={event => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!ready || isBusy || attachments.length >= MAX_ATTACHMENTS}
                onClick={() => fileInputRef.current?.click()}
              >
                <PaperclipIcon className="size-3.5" />
                Attach
              </Button>
              <span className="text-xs text-muted-foreground">
                {status === 'submitted'
                  ? 'Connecting to agent…'
                  : status === 'streaming'
                    ? 'Streaming response & tool execution…'
                    : 'Ready'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {isBusy && (
                <Button type="button" variant="outline" size="sm" onClick={handleStop}>
                  <SquareIcon className="size-3.5" />
                  Stop
                </Button>
              )}
              <Button type="submit" size="sm" disabled={!canSend}>
                <SendIcon className="size-3.5" />
                Send
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
