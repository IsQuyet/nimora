'use client'

import { useRef, useState, type ChangeEvent, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react'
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
import { Textarea } from '@/components/ui/field'
import { routes } from '@/lib/routes'
import {
  ADMIN_AGENT_SUGGESTIONS,
  AGENT_TOOL_LABELS,
  type AdminAgentToolName,
  type AdminAgentUIMessage,
} from '../model'
import { AgentMarkdown, isSafeLocalMediaUrl } from './agent-markdown'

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
type SaveDraftPart = Extract<AdminAgentUIMessage['parts'][number], { type: 'tool-save_post_draft' }>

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

function DraftApprovalPreview({ input }: { input: SaveDraftPart['input'] }) {
  if (!input) return null
  return (
    <div className="mt-2 space-y-2 rounded-lg border bg-background/80 p-3 text-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
        <span className="font-medium text-foreground">
          {input.postId ? 'Update existing draft' : 'Create new draft'}
        </span>
        {input.postId && (
          <span>
            Post ID: <code className="text-foreground">{input.postId}</code>
          </span>
        )}
        {input.expectedRevisionId !== null && (
          <span>
            Expected revision: <code className="text-foreground">#{input.expectedRevisionId}</code>
          </span>
        )}
      </div>
      <div>
        <p className="font-medium text-foreground">{input.title}</p>
        {input.description && (
          <p className="mt-0.5 text-muted-foreground">{input.description}</p>
        )}
      </div>
      <pre className="max-h-48 overflow-auto rounded border bg-muted/30 p-2 font-mono text-[11px] whitespace-pre-wrap text-foreground">
        {input.body}
      </pre>
    </div>
  )
}

function ToolCallCard({
  part,
  onApprovalResponse,
  disabled,
}: {
  part: ToolPart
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
          {part.type === 'tool-save_post_draft' ? (
            <DraftApprovalPreview input={part.input} />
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
  model,
}: {
  configured: boolean
  databaseConfigured: boolean
  model: string
}) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [input, setInput] = useState('')
  const [attachments, setAttachments] = useState<FileUIPart[]>([])
  const [attachmentError, setAttachmentError] = useState<string | null>(null)
  const [stoppedMessageIds, setStoppedMessageIds] = useState<ReadonlySet<string>>(() => new Set())
  const [abortedWithoutMessage, setAbortedWithoutMessage] = useState(false)

  const { messages, status, error, sendMessage, addToolApprovalResponse, stop, setMessages } =
    useChat<AdminAgentUIMessage>({
      transport: new DefaultChatTransport({ api: routes.admin.agentApi }),
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
      onFinish({ isAbort, message }) {
        if (!isAbort) return
        if (message?.id) {
          setStoppedMessageIds(current => {
            const next = new Set(current)
            next.add(message.id)
            return next
          })
        } else {
          setAbortedWithoutMessage(true)
        }
      },
    })

  const isBusy = status === 'submitted' || status === 'streaming'
  const ready = configured && databaseConfigured
  const canSend = ready && !isBusy && (Boolean(input.trim()) || attachments.length > 0)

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

  function handleClearChat() {
    setMessages([])
    setStoppedMessageIds(new Set())
    setAbortedWithoutMessage(false)
    setAttachments([])
    setAttachmentError(null)
  }

  function handleApprovalResponse(args: { id: string; approved: boolean; reason?: string }) {
    void addToolApprovalResponse(args)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/40 px-4 py-3 text-sm">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <BotIcon className="size-4" />
            Draft-safe Author Mode
          </span>
          <span>Model: <code className="text-foreground">{model}</code></span>
          <span>Tools: 7 scoped tools (draft write requires approval)</span>
        </div>
        {messages.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isBusy}
            onClick={handleClearChat}
          >
            <Trash2Icon className="size-3.5" />
            Clear chat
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
          Missing <code className="text-foreground">OPENAI_API_KEY</code> in server environment. Configure it in <code className="text-foreground">.env.local</code> to talk to the assistant.
        </p>
      )}

      <section aria-label="Agent conversation" className="space-y-4">
        {messages.length === 0 ? (
          <div className="rounded-xl border border-dashed p-6">
            <p className="text-sm font-medium text-foreground">
              Ask the assistant to inspect drafts, match media assets, or draft a new post for your approval:
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {ADMIN_AGENT_SUGGESTIONS.map(suggestion => (
                <Button
                  key={suggestion}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!ready || isBusy}
                  className="h-auto whitespace-normal py-2 text-left"
                  onClick={() => void submitPrompt(suggestion, [])}
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <ul aria-label="Messages" className="space-y-4">
            {messages.map(message => {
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
                          return <AgentMarkdown key={`${message.id}-text-${index}`} source={part.text} />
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
      </section>

      <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border bg-card p-4">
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
          rows={3}
          value={input}
          disabled={!ready}
          placeholder={
            ready
              ? 'Ask about drafts, media, or paste an image… (Enter to send, Shift+Enter for newline)'
              : 'Configure database and OPENAI_API_KEY first…'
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
  )
}
