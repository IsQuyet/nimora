'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { useChat } from '@ai-sdk/react'
import {
  DefaultChatTransport,
  getToolName,
  isToolUIPart,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  type FileUIPart,
} from 'ai'
import {
  ArrowUpRightIcon,
  BotIcon,
  BrainIcon,
  CheckCircle2Icon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  FileTextIcon,
  HistoryIcon,
  Loader2Icon,
  MessageSquarePlusIcon,
  PaperclipIcon,
  ShieldAlertIcon,
  SparklesIcon,
  Trash2Icon,
  WrenchIcon,
  XCircleIcon,
  XIcon,
} from 'lucide-react'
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
import { Shimmer } from '@/components/ai-elements/shimmer'
import { SpeechInput } from '@/components/ai-elements/speech-input'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useI18n } from '@/lib/i18n'
import { applyAgentProposalToEditor, getCurrentLiveWritingContext } from '@/lib/writing-context-bridge'
import { routes } from '@/lib/routes'
import { createUuid } from '@/lib/uuid'
import { cn } from '@/lib/utils'
import { formatShortVersionId } from '@/modules/posts/model'
import { applyDraftBodyPatches, type DraftPatchEdit } from '../draft-patch'
import {
  DEFAULT_AGENT_REASONING,
  type AgentAnyToolName,
  type AgentConversationDetail,
  type AgentConversationSummary,
  type AgentModelOption,
  type AgentProtocol,
  type AgentQuotaStatus,
  type AgentReasoningLevel,
  type SavePostDraftToolOutput,
  type SharedAgentUIMessage,
} from '../model'
import {
  AgentConversationScroll,
  type AgentConversationScrollHandle,
} from './agent-conversation-scroll'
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
type ProposedDraftOutput = Extract<SavePostDraftToolOutput, { status: 'proposed' }>

export type AgentWorkspaceProps = {
  configured: boolean
  databaseConfigured: boolean
  mode?: 'admin' | 'public'
  anonymous?: boolean
  protocol?: AgentProtocol
  model: string
  models?: AgentModelOption[]
  variant?: 'page' | 'drawer'
  contextPost?: {
    id: string
    title?: string
    date?: string | null
    body?: string
    versionId?: string | null
  }
  initialConversations?: AgentConversationSummary[]
  initialDetail?: AgentConversationDetail | null
  quotaStatus?: AgentQuotaStatus | null
  onQuotaRefresh?: () => void
  onDraftSaved?: (draft: SavedDraftOutput) => void
  onProposalApplied?: (proposal: ProposedDraftOutput) => void
  pendingSelection?: { id: number; text: string } | null
  onClearPendingSelection?: () => void
}

function formatReadToolSummary(
  part: ToolPart,
  t: ReturnType<typeof useI18n>['t'],
): string | null {
  if (part.state !== 'output-available') return null
  switch (part.type) {
    case 'tool-list_all_posts':
    case 'tool-list_published_posts':
      return t.agent.toolSummaryPosts(part.output.posts.length)
    case 'tool-search_site': {
      const query = typeof part.input?.q === 'string' ? part.input.q.trim() : ''
      return t.agent.toolSummarySearchHits(part.output.hits.length, query || undefined)
    }
    case 'tool-read_post_draft':
    case 'tool-read_published_post':
      return part.output.found
        ? t.agent.toolSummaryPostTitle(part.output.title)
        : t.agent.toolSummaryNotFound
    case 'tool-list_published_gallery':
      return t.agent.toolSummaryGallery(part.output.items.length)
    case 'tool-list_media_assets':
      return t.agent.toolSummaryMedia(part.output.assets.length)
    default:
      return null
  }
}

const REASONING_AUTO_CLOSE_MS = 1000

/**
 * 对齐 AI Elements 官方 Reasoning 状态机：
 * - 流式思考时自动展开，结束时记录耗时并在 1000ms 后自动收起；
 * - 依赖 `hasEverStreamed && !streaming && isOpen && !hasAutoClosed` 条件，确保 StrictMode 下不丢自动折叠；
 * - 收起后或用户手动操作后完全尊重用户状态。
 */
function ReasoningTrace({ text, streaming }: { text: string; streaming: boolean }) {
  const { t } = useI18n()
  const [isOpen, setIsOpen] = useState(streaming)
  const [hasEverStreamed, setHasEverStreamed] = useState(streaming)
  const [hasAutoClosed, setHasAutoClosed] = useState(false)
  const [durationSeconds, setDurationSeconds] = useState<number | null>(null)
  const startTimeRef = useRef<number | null>(null)

  useEffect(() => {
    if (streaming) {
      if (startTimeRef.current === null) {
        startTimeRef.current = Date.now()
      }
      if (!hasEverStreamed || (!isOpen && !hasAutoClosed)) {
        const openTimer = window.setTimeout(() => {
          setHasEverStreamed(true)
          if (!hasAutoClosed) {
            setIsOpen(true)
          }
        }, 0)
        return () => window.clearTimeout(openTimer)
      }
      return
    }

    if (startTimeRef.current === null) return
    const startedAt = startTimeRef.current
    const durationTimer = window.setTimeout(() => {
      setDurationSeconds(Math.max(1, Math.ceil((Date.now() - startedAt) / 1000)))
      startTimeRef.current = null
    }, 0)
    return () => window.clearTimeout(durationTimer)
  }, [hasAutoClosed, hasEverStreamed, isOpen, streaming])

  useEffect(() => {
    if (!hasEverStreamed || streaming || !isOpen || hasAutoClosed) return
    const collapseTimer = window.setTimeout(() => {
      setIsOpen(false)
      setHasAutoClosed(true)
    }, REASONING_AUTO_CLOSE_MS)
    return () => window.clearTimeout(collapseTimer)
  }, [hasAutoClosed, hasEverStreamed, isOpen, streaming])

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={nextOpen => {
        setIsOpen(nextOpen)
        setHasAutoClosed(true)
      }}
      className="not-prose"
    >
      <CollapsibleTrigger className="flex w-fit cursor-pointer items-center gap-1.5 rounded-md py-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground">
        <BrainIcon className="size-3.5 shrink-0" aria-hidden="true" />
        {streaming ? (
          <Shimmer as="span" className="text-xs font-medium">
            {t.agent.thinking}
          </Shimmer>
        ) : (
          <span>
            {durationSeconds !== null
              ? t.agent.thoughtForSeconds(durationSeconds)
              : t.agent.thoughtProcess}
          </span>
        )}
        <ChevronDownIcon
          className={cn(
            'size-3.5 shrink-0 transition-transform',
            isOpen ? 'rotate-180' : 'rotate-0',
          )}
          aria-hidden="true"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-1.5 whitespace-pre-wrap border-l-2 border-border/70 pl-3 text-xs leading-relaxed text-muted-foreground">
        {text}
      </CollapsibleContent>
    </Collapsible>
  )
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
        part.output.found &&
        !part.output.truncated
      ) {
        baselines.set(part.output.id, {
          title: part.output.title,
          date: part.output.date,
          body: part.output.body,
          versionId: part.output.versionId,
        })
      }
    }
  }
  return baselines
}

function CopyAssistantButton({ text }: { text: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    },
    [],
  )

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // 忽略无剪贴板权限时的错误
    }
  }

  return (
    <Button
      type="button"
      variant="quiet"
      size="sm"
      aria-label={copied ? t.agent.copiedResponse : t.agent.copyResponse}
      onClick={() => void handleCopy()}
      className="h-7 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
    >
      {copied ? (
        <CheckIcon className="size-3.5 text-primary" aria-hidden="true" />
      ) : (
        <CopyIcon className="size-3.5" aria-hidden="true" />
      )}
      <span>{copied ? t.agent.copiedResponse : t.agent.copyResponse}</span>
    </Button>
  )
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
  const { t } = useI18n()
  const toolName = getToolName(part) as AgentAnyToolName
  const label = t.agent.toolLabels[toolName] ?? toolName
  const isApprovalRequested = part.state === 'approval-requested'
  const isSaveTool = part.type === 'tool-save_post_draft'
  const isPatchTool = part.type === 'tool-patch_post_draft'
  const isDraftWriteTool = isSaveTool || isPatchTool

  const statusText =
    part.state === 'approval-requested'
      ? t.agent.toolStatusNeedsApproval
      : part.state === 'approval-responded'
        ? t.agent.toolStatusSubmitted
        : part.state === 'output-available'
          ? t.agent.toolStatusDone
          : part.state === 'output-error'
            ? t.agent.toolStatusFailed
            : part.state === 'output-denied'
              ? t.agent.toolStatusDeclined
              : t.agent.toolStatusRunning

  const saveInput = isSaveTool && part.input ? part.input : null
  const patchInput = isPatchTool && part.input ? part.input : null
  const targetPostId = saveInput?.postId ?? patchInput?.postId ?? null
  const expectedVersion = saveInput?.expectedVersionId ?? patchInput?.expectedVersionId ?? null
  const contextMatchesVersion =
    targetPostId &&
    contextPost &&
    contextPost.id === targetPostId &&
    (contextPost.versionId ?? null) === expectedVersion
  const writeBaseline = contextMatchesVersion
    ? {
        title: contextPost.title ?? '',
        date: contextPost.date ?? null,
        body: contextPost.body ?? '',
        versionId: contextPost.versionId ?? null,
      }
    : targetPostId
      ? baselines.get(targetPostId) ?? null
      : null
  const completePatchEdits: DraftPatchEdit[] = Array.isArray(patchInput?.edits)
    ? patchInput.edits.filter(
        (edit): edit is DraftPatchEdit =>
          Boolean(
            edit &&
              typeof edit.target === 'string' &&
              edit.target.length > 0 &&
              typeof edit.replacement === 'string',
          ),
      )
    : []
  const synthesizedPatch =
    patchInput && writeBaseline && completePatchEdits.length > 0
      ? applyDraftBodyPatches(writeBaseline.body, completePatchEdits)
      : null

  const isProminentCard =
    isApprovalRequested ||
    (isDraftWriteTool && part.state === 'output-available') ||
    part.state === 'output-error' ||
    part.state === 'output-denied'
  const isRunning = part.state !== 'output-available'

  if (!isProminentCard) {
    const summary = formatReadToolSummary(part, t)
    return (
      <div className="not-prose flex w-fit max-w-full items-center gap-1.5 py-0.5 text-xs text-muted-foreground">
        {isRunning ? (
          <Loader2Icon className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
        ) : (
          <CheckIcon className="size-3.5 shrink-0" aria-hidden="true" />
        )}
        {isRunning ? (
          <Shimmer as="span" className="truncate text-xs font-medium">
            {label}
          </Shimmer>
        ) : (
          <span className="truncate">{label}</span>
        )}
        {summary && (
          <span className="truncate text-muted-foreground/80">· {summary}</span>
        )}
      </div>
    )
  }

  return (
    <div
      className={cn(
        'rounded-xl border px-3.5 py-3 text-sm',
        isApprovalRequested ? 'border-primary/35 bg-accent/25' : 'bg-card/80',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 font-medium text-foreground">
          {isApprovalRequested ? (
            <ShieldAlertIcon className="size-3.5 shrink-0 text-primary" />
          ) : part.state === 'output-available' ? (
            <CheckCircle2Icon className="size-3.5 shrink-0 text-muted-foreground" />
          ) : part.state === 'output-error' || part.state === 'output-denied' ? (
            <XCircleIcon className="size-3.5 shrink-0 text-destructive" />
          ) : (
            <Loader2Icon className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
          )}
          <span className="truncate">{label}</span>
          <Badge variant="outline" className="font-normal text-muted-foreground">
            {statusText}
          </Badge>
        </div>
      </div>

      {isApprovalRequested && isSaveTool && saveInput && (
        <div className="mt-3 space-y-2.5 border-t pt-2.5">
          <DraftApprovalPreview
            postId={saveInput.postId ?? null}
            expectedVersionId={saveInput.expectedVersionId ?? null}
            title={saveInput.title ?? ''}
            body={saveInput.body ?? ''}
            baseline={writeBaseline}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={disabled}
              onClick={() => onApprovalResponse({ id: part.approval.id, approved: true })}
            >
              <CheckIcon />
              {t.agent.approveSaveDraft}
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
                  reason: t.agent.denyReason,
                })
              }
            >
              <XIcon />
              {t.agent.deny}
            </Button>
          </div>
        </div>
      )}

      {isApprovalRequested && isPatchTool && patchInput && (
        <div className="mt-3 space-y-2.5 border-t pt-2.5">
          {synthesizedPatch?.ok && writeBaseline ? (
            <DraftApprovalPreview
              postId={patchInput.postId ?? null}
              expectedVersionId={patchInput.expectedVersionId ?? null}
              title={patchInput.title ?? writeBaseline.title}
              body={synthesizedPatch.body}
              baseline={writeBaseline}
            />
          ) : (
            <div className="mt-2 space-y-2 rounded-lg border bg-background/80 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                <span className="font-medium text-foreground">{t.agent.diffUpdateExisting}</span>
                {patchInput.postId && (
                  <span>
                    {t.agent.diffPostId} <code className="text-foreground">{patchInput.postId}</code>
                  </span>
                )}
                {patchInput.expectedVersionId && (
                  <span>
                    {t.agent.diffExpectedRevision}{' '}
                    <code className="text-foreground">{formatShortVersionId(patchInput.expectedVersionId)}</code>
                  </span>
                )}
              </div>
              {patchInput.title && (
                <p className="font-medium text-foreground">{patchInput.title}</p>
              )}
              <div className="max-h-56 space-y-2 overflow-auto font-mono">
                {completePatchEdits.map((edit, idx) => (
                  <div
                    key={idx}
                    className="space-y-1 rounded border bg-muted/20 p-2"
                  >
                    <div className="flex gap-2 whitespace-pre-wrap text-destructive line-through">
                      <span className="w-3 shrink-0 select-none opacity-70">-</span>
                      <span className="min-w-0 flex-1 break-words">{edit.target}</span>
                    </div>
                    <div className="flex gap-2 whitespace-pre-wrap text-foreground">
                      <span className="w-3 shrink-0 select-none opacity-70">+</span>
                      <span className="min-w-0 flex-1 break-words">{edit.replacement || '(deleted)'}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={disabled}
              onClick={() => onApprovalResponse({ id: part.approval.id, approved: true })}
            >
              <CheckIcon />
              {t.agent.approveSaveDraft}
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
                  reason: t.agent.denyReason,
                })
              }
            >
              <XIcon />
              {t.agent.deny}
            </Button>
          </div>
        </div>
      )}

      {isDraftWriteTool && part.state === 'output-available' && part.output.status === 'saved' && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs">
          <span className="text-muted-foreground">
            {t.agent.createdDraft} · {formatShortVersionId(part.output.draft.versionId)}
          </span>
          <div className="flex items-center gap-3">
            <Link href={routes.admin.post(part.output.draft.id)} className="font-medium text-foreground underline underline-offset-4">
              {t.agent.openInEditor}
            </Link>
            <Link
              href={routes.admin.postHistory(part.output.draft.id)}
              className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              {t.agent.revisionHistory}
            </Link>
          </div>
        </div>
      )}

      {isDraftWriteTool && part.state === 'output-available' && part.output.status === 'proposed' && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs">
          <span className="text-muted-foreground">{t.agent.appliedToEditor}</span>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs"
              onClick={() => {
                if (part.output.status !== 'proposed') return
                applyAgentProposalToEditor({
                  postId: part.output.postId,
                  title: part.output.title,
                  body: part.output.body,
                })
              }}
            >
              {t.agent.applyToEditorBtn}
            </Button>
            <Link
              href={routes.admin.post(part.output.postId)}
              className="font-medium text-foreground underline underline-offset-4"
            >
              {t.agent.openInEditor}
            </Link>
          </div>
        </div>
      )}

      {isDraftWriteTool &&
        part.state === 'output-available' &&
        part.output.status !== 'saved' &&
        part.output.status !== 'proposed' && (
          <p className="mt-2 border-t pt-2 text-xs text-destructive">{part.output.message}</p>
        )}

      {part.state === 'output-error' && (
        <p className="mt-1.5 text-xs text-destructive">{part.errorText}</p>
      )}
    </div>
  )
}

function FileAttachmentPart({ part }: { part: FileUIPart }) {
  const { t } = useI18n()
  if (isRenderableImageFilePart(part)) {
    return (
      <figure className="space-y-1">
        { }
        <img
          src={part.url}
          alt={part.filename ?? t.agent.attachedImageAlt}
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
  const { t } = useI18n()
  const attachments = usePromptInputAttachments()
  if (attachments.files.length === 0) return null

  return (
    <PromptInputHeader>
      <ul aria-label={t.agent.pendingAttachments} className="flex flex-wrap gap-2">
        {attachments.files.map(file => (
          <li
            key={file.id}
            className="inline-flex items-center gap-2 rounded-lg border bg-muted/40 py-1 pr-1 pl-2.5 text-xs"
          >
            {file.mediaType?.startsWith('image/') && file.url ? (
              <>
                { }
                <img
                  src={file.url}
                  alt={file.filename ?? t.agent.attachmentPreviewAlt}
                  className="size-8 rounded object-cover"
                />
              </>
            ) : (
              <FileTextIcon className="size-4 text-muted-foreground" />
            )}
            <span className="max-w-40 truncate text-foreground">{file.filename || file.mediaType}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t.agent.removeAttachment(file.filename || 'attachment')}
              onClick={() => attachments.remove(file.id)}
              className="-my-0.5 text-muted-foreground"
            >
              <XIcon className="size-3.5" aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
    </PromptInputHeader>
  )
}

function AttachFilesButton({ disabled }: { disabled: boolean }) {
  const { t } = useI18n()
  const attachments = usePromptInputAttachments()
  return (
    <PromptInputButton
      aria-label={t.agent.attachFiles}
      disabled={disabled || attachments.files.length >= MAX_ATTACHMENTS}
      size="icon-sm"
      tooltip={t.agent.attachFilesTooltip}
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
  anonymous = false,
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
  onProposalApplied,
  pendingSelection = null,
  onClearPendingSelection,
}: AgentWorkspaceProps) {
  const router = useRouter()
  const { t } = useI18n()
  const isPublic = mode === 'public'
  const chatApi = isPublic ? routes.agentApi : routes.admin.agentApi
  const conversationsApi = isPublic ? routes.agentConversationsApi : routes.admin.agentConversationsApi
  const conversationApi = isPublic ? routes.agentConversationApi : routes.admin.agentConversationApi

  const promptController = usePromptInputController()
  const conversationRef = useRef<AgentConversationScrollHandle | null>(null)
  const [conversations, setConversations] = useState<AgentConversationSummary[]>(initialConversations)
  // 将当前会话 id 与其初始消息绑定为单一状态，切换会话时由 useChat 按新 id 初始化对应历史消息
  const [activeSession, setActiveSession] = useState<{
    id: string
    messages: SharedAgentUIMessage[]
  }>(() => ({
    id: initialDetail?.conversation.id ?? createUuid(),
    messages: (initialDetail?.messages ?? []) as SharedAgentUIMessage[],
  }))
  const activeConversationId = activeSession.id
  const [selectedModel, setSelectedModel] = useState<string>(() => initialDetail?.conversation.model || model)
  const effectiveModel = selectedModel || model
  const [reasoningLevel, setReasoningLevel] = useState<AgentReasoningLevel>(DEFAULT_AGENT_REASONING)
  const [loadingConversation, setLoadingConversation] = useState(false)
  const [deletingConversationId, setDeletingConversationId] = useState<string | null>(null)
  const [pendingDeleteConversation, setPendingDeleteConversation] = useState<{
    id: string
    title: string
  } | null>(null)
  const [conversationError, setConversationError] = useState<string | null>(null)
  const [attachmentError, setAttachmentError] = useState<string | null>(null)
  const [stoppedMessageIds, setStoppedMessageIds] = useState<ReadonlySet<string>>(() => new Set())
  const [abortedWithoutMessage, setAbortedWithoutMessage] = useState(false)

  const contextPostId = contextPost?.id ?? null
  const notifiedSaveCallIdsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    if (!pendingSelection || isPublic) return
    const frame = window.requestAnimationFrame(() => {
      const textarea = document.getElementById('agent-prompt') as HTMLTextAreaElement | null
      textarea?.focus()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [isPublic, pendingSelection])

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: chatApi,
        prepareSendMessagesRequest: ({ id, messages }) => {
          const bridgeDraft = !isPublic ? getCurrentLiveWritingContext() : null
          const live =
            bridgeDraft && (!contextPostId || bridgeDraft.id === contextPostId)
              ? bridgeDraft
              : null
          const liveDraft =
            live && live.body.length <= 80_000
              ? {
                  id: live.id,
                  title: live.title.slice(0, 300),
                  date: live.date,
                  body: live.body,
                  versionId: live.versionId,
                }
              : undefined
          return {
            body: {
              conversationId: id,
              postId: contextPostId,
              ...(liveDraft ? { liveDraft } : {}),
              model: effectiveModel,
              reasoning: reasoningLevel,
              messages,
            },
          }
        },
      }),
    [chatApi, contextPostId, effectiveModel, isPublic, reasoningLevel],
  )

  async function refreshConversationList() {
    if (!databaseConfigured || anonymous) return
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

  const {
    messages,
    status,
    error,
    sendMessage,
    addToolApprovalResponse,
    stop,
    clearError,
  } = useChat<SharedAgentUIMessage>({
    id: activeSession.id,
    messages: activeSession.messages,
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
      if (message) {
        for (const part of message.parts) {
          if (
            (part.type === 'tool-save_post_draft' || part.type === 'tool-patch_post_draft') &&
            part.state === 'output-available' &&
            !notifiedSaveCallIdsRef.current.has(part.toolCallId)
          ) {
            if (part.output.status === 'saved') {
              notifiedSaveCallIdsRef.current.add(part.toolCallId)
              onDraftSaved?.(part.output.draft)
            } else if (part.output.status === 'proposed') {
              notifiedSaveCallIdsRef.current.add(part.toolCallId)
              applyAgentProposalToEditor({
                postId: part.output.postId,
                title: part.output.title,
                body: part.output.body,
              })
              onProposalApplied?.(part.output)
            }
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
  const canInteract =
    databaseConfigured &&
    (!isPublic || (!quotaStatus?.blocked && !quotaStatus?.tripped && (quotaStatus ? quotaStatus.enabled : true)))
  const ready = configured && canInteract
  const hasComposerContent =
    Boolean(promptController.textInput.value.trim()) || promptController.attachments.files.length > 0
  const baselines = useMemo(() => findReadDraftBaselines(messages), [messages])

  async function selectConversation(id: string) {
    if (isBusy || id === activeConversationId) return
    setLoadingConversation(true)
    setConversationError(null)
    try {
      const response = await fetch(conversationApi(id), { cache: 'no-store' })
      if (!response.ok) {
        setConversationError(t.agent.loadConversationFailed)
        return
      }
      const detail = (await response.json()) as AgentConversationDetail
      clearError?.()
      setActiveSession({
        id: detail.conversation.id,
        messages: detail.messages as SharedAgentUIMessage[],
      })
      if (detail.conversation.model) {
        setSelectedModel(detail.conversation.model)
      }
      setStoppedMessageIds(new Set())
      setAbortedWithoutMessage(false)
    } catch {
      setConversationError(t.agent.loadConversationFailed)
    } finally {
      setLoadingConversation(false)
    }
  }

  function startNewConversation() {
    if (isBusy) return
    clearError?.()
    setActiveSession({
      id: createUuid(),
      messages: [],
    })
    setStoppedMessageIds(new Set())
    setAbortedWithoutMessage(false)
    promptController.attachments.clear()
    setAttachmentError(null)
    setConversationError(null)
  }

  async function deleteSavedConversation(id: string) {
    if (isBusy) return
    setDeletingConversationId(id)
    setConversationError(null)
    try {
      const response = await fetch(conversationApi(id), {
        method: 'DELETE',
      })
      if (!response.ok) {
        setConversationError(t.agent.deleteConversationFailed)
        return
      }
      setConversations(current => current.filter(item => item.id !== id))
      if (activeConversationId === id) {
        startNewConversation()
      }
    } catch {
      setConversationError(t.agent.deleteConversationFailed)
    } finally {
      setDeletingConversationId(null)
      setPendingDeleteConversation(null)
    }
  }

  async function submitPrompt(
    text: string,
    files: FileUIPart[],
    options?: { includeSelection?: boolean; preserveInputOnUnconfigured?: boolean },
  ) {
    const trimmed = text.trim()
    if (!canInteract || isBusy || (!trimmed && files.length === 0)) return
    if (!configured) {
      if (isPublic) {
        toast.info(t.agent.unconfiguredPublic)
      } else {
        toast.info(t.agent.unconfiguredAdminToast, {
          action: {
            label: t.agent.configureModelsBtn,
            onClick: () => router.push(routes.admin.settingsSystem),
          },
        })
      }
      if (options?.preserveInputOnUnconfigured) {
        throw new Error('AGENT_UNCONFIGURED')
      }
      return
    }
    if (!ready) return
    setAttachmentError(null)
    setAbortedWithoutMessage(false)
    const shouldIncludeSelection = options?.includeSelection ?? true
    const quotedSelection =
      shouldIncludeSelection && !isPublic && pendingSelection ? pendingSelection.text.trim() : ''
    const finalText = quotedSelection
      ? `${t.agent.selectedExcerptPrefix}\n> ${quotedSelection.replaceAll('\n', '\n> ')}\n\n${trimmed}`
      : trimmed
    if (quotedSelection) {
      onClearPendingSelection?.()
    }
    conversationRef.current?.scrollToBottom('smooth')
    await sendMessage({
      text: finalText,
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
      ? t.agent.publicContextSuggestions(contextPost.id)
      : t.agent.publicSuggestions
    : contextPost
      ? t.agent.adminContextSuggestions(contextPost.id)
      : t.agent.adminSuggestions
  const emptySubtitle = isPublic
    ? contextPost
      ? t.agent.publicDescContext(contextPost.id.slice(0, 8))
      : t.agent.publicDescSite
    : contextPost
      ? t.agent.adminDescContext('editing', contextPost.id.slice(0, 8))
      : t.agent.adminDescSite
  const lastMessage = messages[messages.length - 1]
  const showPendingThinking =
    status === 'submitted' ||
    (isBusy &&
      (!lastMessage ||
        lastMessage.role === 'user' ||
        lastMessage.parts.every(part => part.type === 'step-start')))

  return (
    <div
      className={cn(
        isDrawer ? 'flex min-h-0 flex-1 flex-col' : 'grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]',
      )}
    >
      {!isDrawer && (
        <aside aria-label={t.agent.conversationHistory} className="space-y-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isBusy}
            onClick={startNewConversation}
            className="w-full justify-start"
          >
            <MessageSquarePlusIcon aria-hidden="true" />
            {t.agent.newConversation}
          </Button>
          {conversations.length > 0 ? (
            <ul aria-label={t.agent.savedConversations} className="space-y-1">
              {conversations.map(item => {
                const selected = item.id === activeConversationId
                return (
                  <li
                    key={item.id}
                    className={cn(
                      'group flex items-center gap-1 rounded-lg border pr-1 text-sm transition-colors',
                      selected
                        ? 'border-border bg-accent text-foreground'
                        : 'border-transparent hover:bg-accent/50',
                    )}
                  >
                    <button
                      type="button"
                      aria-current={selected ? 'true' : undefined}
                      disabled={isBusy || loadingConversation}
                      onClick={() => void selectConversation(item.id)}
                      className="min-w-0 flex-1 cursor-pointer select-none rounded-lg px-2.5 py-2 text-left outline-offset-2 outline-ring focus-visible:outline-2"
                    >
                      <p className="truncate font-medium">{item.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {t.agent.messageCount(item.messageCount)}
                      </p>
                    </button>
                    <Button
                      type="button"
                      variant="quiet"
                      size="icon-sm"
                      aria-label={t.agent.deleteConversation(item.title)}
                      disabled={isBusy || deletingConversationId === item.id}
                      onClick={() => setPendingDeleteConversation({ id: item.id, title: item.title })}
                      className="opacity-70 hover:text-destructive hover:opacity-100"
                    >
                      <Trash2Icon className="size-4" aria-hidden="true" />
                    </Button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="px-1 text-xs text-muted-foreground">
              {t.agent.noSavedConversationsSidebar}
            </p>
          )}
        </aside>
      )}

      <div className={cn(isDrawer ? 'flex min-h-0 flex-1 flex-col' : 'min-w-0 space-y-4')}>
        <div
          className={cn(
            'flex shrink-0 items-center justify-between gap-2 text-xs',
            isDrawer
              ? 'border-b bg-muted/20 px-4 py-2'
              : 'rounded-xl border bg-muted/40 px-3 py-1.5 sm:text-sm',
          )}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-muted-foreground">
            {!isDrawer && (
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <BotIcon className="size-3.5" />
                {isPublic ? t.agent.modePublic : t.agent.modeAuthor}
              </span>
            )}
            {!isDrawer && protocol && (
              <span>{t.agent.protocolLabel} <code className="text-foreground">{protocol}</code></span>
            )}
            {contextPost ? (
              <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full bg-muted/70 px-2.5 py-0.5 text-xs">
                <FileTextIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="shrink-0">{t.agent.contextLabel}</span>
                <span className="truncate font-medium text-foreground">
                  {contextPost.title || contextPost.id.slice(0, 8)}
                </span>
              </span>
            ) : (
              isDrawer && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <SparklesIcon className="size-3.5 shrink-0" aria-hidden="true" />
                  {isPublic ? t.agent.siteAssistant : t.agent.siteContext}
                </span>
              )
            )}
            {isPublic && quotaStatus && (
              <span className="text-xs text-muted-foreground">
                {t.agent.quotaSummary(
                  quotaStatus.remainingRequests,
                  quotaStatus.dailyRequestLimit,
                  quotaStatus.remainingTokens.toLocaleString(),
                )}
              </span>
            )}
          </div>
          {isDrawer && (
            <div className="flex shrink-0 items-center gap-1">
              {!anonymous && (
                <DropdownMenu
                  onOpenChange={open => {
                    if (open) {
                      void refreshConversationList()
                    }
                  }}
                >
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs text-foreground"
                      disabled={isBusy || loadingConversation}
                      aria-label={t.agent.conversationHistory}
                    >
                      <HistoryIcon className="size-3.5" aria-hidden="true" />
                      <span>{t.agent.history}</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-72">
                    <DropdownMenuLabel>{t.agent.recentConversations}</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {conversations.length > 0 ? (
                      conversations.slice(0, 12).map(item => {
                        const selected = item.id === activeConversationId
                        return (
                          <div key={item.id} className="flex items-center gap-1">
                            <DropdownMenuItem
                              data-active={selected ? 'true' : undefined}
                              onSelect={() => void selectConversation(item.id)}
                              className="flex min-w-0 flex-1 items-center justify-between gap-2"
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <CheckIcon
                                  className={cn('size-4 shrink-0', selected ? 'opacity-100' : 'opacity-0')}
                                  aria-hidden="true"
                                />
                                <span className="truncate">{item.title}</span>
                              </span>
                              <span className="shrink-0 text-xs text-muted-foreground">
                                {item.messageCount}
                              </span>
                            </DropdownMenuItem>
                            <Button
                              type="button"
                              variant="quiet"
                              size="icon-sm"
                              aria-label={t.agent.deleteConversation(item.title)}
                              disabled={isBusy || deletingConversationId === item.id}
                              onClick={() => setPendingDeleteConversation({ id: item.id, title: item.title })}
                              className="hover:text-destructive"
                            >
                              <Trash2Icon className="size-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        )
                      })
                    ) : (
                      <p className="px-2.5 py-2 text-xs text-muted-foreground">{t.agent.noSavedConversations}</p>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              {messages.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-foreground"
                  disabled={isBusy}
                  onClick={startNewConversation}
                >
                  <MessageSquarePlusIcon className="size-3.5" aria-hidden="true" />
                  <span>{t.agent.newChat}</span>
                </Button>
              )}
            </div>
          )}
        </div>

        {!databaseConfigured && (
          <p
            role="status"
            className={cn(
              'rounded-xl border bg-muted/50 px-4 py-3 text-sm text-muted-foreground',
              isDrawer && 'mx-4 mt-3',
            )}
          >
            {t.agent.dbNotConfiguredPrefix}
            <code className="text-foreground">DATABASE_URL</code>
            {t.agent.dbNotConfiguredSuffix}
          </p>
        )}

        <AgentConversationScroll
          isStreaming={isBusy}
          resetKey={activeConversationId}
          handleRef={conversationRef}
          ariaLabel="Agent conversation"
          className={cn(
            'min-w-0',
            isDrawer ? 'min-h-0 flex-1' : 'h-[60vh] min-h-80 rounded-2xl border bg-background/60',
          )}
          contentClassName={cn(isDrawer ? 'gap-5 px-4 py-5' : 'gap-6 p-5')}
        >
            {messages.length === 0 ? (
              <div className="flex size-full flex-1 flex-col items-center justify-center gap-5 px-2 py-6 text-center">
                <div className="flex flex-col items-center gap-2 text-center">
                  <div className="inline-flex size-10 items-center justify-center rounded-2xl border bg-muted/40">
                    <BotIcon className="size-5 text-foreground" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-foreground">
                      {isPublic
                        ? contextPost
                          ? t.agent.emptyPublicContext
                          : t.agent.emptyPublicSite
                        : contextPost
                          ? t.agent.emptyAdminContext
                          : t.agent.emptyAdminSite}
                    </p>
                    <p className="mx-auto max-w-xs text-xs leading-relaxed text-muted-foreground">
                      {emptySubtitle}
                    </p>
                  </div>
                </div>
                <div className="flex w-full max-w-sm flex-col gap-2">
                  {suggestions.map(suggestion => (
                    <button
                      key={suggestion}
                      type="button"
                      disabled={!canInteract || isBusy}
                      onClick={() => void submitPrompt(suggestion, [], { includeSelection: false })}
                      className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border bg-background/70 px-3.5 py-2.5 text-left text-sm text-foreground transition-colors outline-offset-2 outline-ring hover:border-primary/25 hover:bg-accent/50 focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <SparklesIcon className="size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden="true" />
                        <span className="leading-snug">{suggestion}</span>
                      </span>
                      <ArrowUpRightIcon
                        className="size-3.5 shrink-0 text-muted-foreground/60 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message, messageIndex) => {
                const isLastStreamingAssistant =
                  isBusy && message.role === 'assistant' && messageIndex === messages.length - 1
                const wasStopped = message.role === 'assistant' && stoppedMessageIds.has(message.id)
                const hasVisiblePart = message.parts.some(part => part.type !== 'step-start')
                if (message.role === 'assistant' && !hasVisiblePart && !wasStopped) {
                  return null
                }
                const assistantPlainText =
                  message.role === 'assistant'
                    ? message.parts
                        .filter((part): part is Extract<typeof part, { type: 'text' }> => part.type === 'text')
                        .map(part => part.text)
                        .join('\n\n')
                        .trim()
                    : ''

                return (
                  <div
                    key={message.id}
                    className={cn(
                      'group flex w-full flex-col gap-2',
                      message.role === 'user' ? 'is-user ml-auto max-w-[88%] justify-end' : 'is-assistant max-w-full',
                    )}
                  >
                    <div
                      className={cn(
                        'flex min-w-0 max-w-full flex-col gap-2.5 text-sm',
                        message.role === 'user'
                          ? 'ml-auto w-fit rounded-2xl rounded-br-md bg-accent px-3.5 py-2.5 text-accent-foreground'
                          : 'w-full text-foreground',
                      )}
                    >
                      {message.parts.map((part, index) => {
                        if (part.type === 'reasoning') {
                          const reasoningStreaming = isLastStreamingAssistant && part.state === 'streaming'
                          return (
                            <ReasoningTrace
                              key={`${message.id}-reasoning-${index}`}
                              text={part.text}
                              streaming={reasoningStreaming}
                            />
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
                            <div key={`${message.id}-text-${index}`} className="whitespace-pre-wrap break-words leading-relaxed">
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
                          {t.agent.stoppedByUser}
                        </p>
                      )}
                      {message.role === 'assistant' && !isLastStreamingAssistant && assistantPlainText && (
                        <div className="flex items-center gap-1 pt-0.5 opacity-75 transition-opacity group-hover:opacity-100">
                          <CopyAssistantButton text={assistantPlainText} />
                        </div>
                      )}
                    </div>
                  </div>
                )
              })
            )}
            {showPendingThinking && (
              <div role="status" className="flex items-center gap-1.5 py-0.5 text-xs text-muted-foreground">
                <SparklesIcon className="size-3.5 shrink-0" aria-hidden="true" />
                <Shimmer as="span" className="text-xs font-medium">
                  {t.agent.generatingResponse}
                </Shimmer>
              </div>
            )}
            {abortedWithoutMessage && (
              <p role="status" className="text-xs italic text-muted-foreground">
                {t.agent.stoppedByUser}
              </p>
            )}
        </AgentConversationScroll>

        <div
          className={cn(
            'shrink-0 space-y-2',
            isDrawer && 'border-t bg-popover/95 px-3.5 py-3',
          )}
        >
          {conversationError && (
            <Alert variant="destructive">
              <AlertDescription>{conversationError}</AlertDescription>
            </Alert>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error.message || t.agent.requestFailed}</AlertDescription>
            </Alert>
          )}

          {attachmentError && (
            <p role="alert" className="text-xs text-destructive">
              {attachmentError}
            </p>
          )}

          {!isPublic && pendingSelection && (
            <div className="space-y-2 rounded-xl border bg-muted/35 px-3 py-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <SparklesIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  {t.agent.selectedExcerptLabel}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t.agent.clearSelectedExcerpt}
                  onClick={() => onClearPendingSelection?.()}
                  className="-my-1 -mr-1.5 text-muted-foreground"
                >
                  <XIcon className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
              <blockquote className="line-clamp-3 border-l-2 border-border pl-2.5 text-muted-foreground whitespace-pre-wrap">
                {pendingSelection.text}
              </blockquote>
              <div className="flex flex-wrap gap-1.5">
                {[
                  t.agent.inlineQuickPolish,
                  t.agent.inlineQuickTighten,
                  t.agent.inlineQuickFactCheck,
                ].map(actionLabel => (
                  <Button
                    key={actionLabel}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2.5 text-xs"
                    disabled={!canInteract || isBusy}
                    onClick={() => void submitPrompt(actionLabel, [])}
                  >
                    {actionLabel}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <PromptInput
            className="[&_[data-slot=input-group]]:rounded-2xl [&_[data-slot=input-group]]:bg-background/80 [&_[data-slot=input-group]]:shadow-xs"
            accept={isPublic ? '' : ACCEPT_ATTRIBUTE}
            multiple={!isPublic}
            maxFiles={isPublic ? 0 : MAX_ATTACHMENTS}
            maxFileSize={MAX_ATTACHMENT_BYTES}
            onError={err =>
              setAttachmentError(isPublic ? t.agent.attachmentsDisabledPublic : err.message)
            }
            onSubmit={async ({ text, files }) => {
              await submitPrompt(text, files, { preserveInputOnUnconfigured: true })
            }}
          >
            <PendingAttachmentList />
            <PromptInputBody>
              <label htmlFor="agent-prompt" className="sr-only">
                Prompt
              </label>
              <PromptInputTextarea
                id="agent-prompt"
                disabled={!canInteract}
                placeholder={
                  canInteract
                    ? isPublic
                      ? t.agent.promptPublic
                      : t.agent.promptAdmin
                    : isPublic
                      ? t.agent.promptUnavailablePublic
                      : t.agent.promptUnavailableAdmin
                }
              />
            </PromptInputBody>
            <PromptInputFooter>
              <PromptInputTools className="text-foreground">
                {!isPublic && <AttachFilesButton disabled={!canInteract || isBusy} />}
                <SpeechInput
                  aria-label={t.agent.voiceInput}
                  disabled={!canInteract || isBusy}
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
                  configureHref={!isPublic ? routes.admin.settingsSystem : undefined}
                  reasoning={reasoningLevel}
                  onSelectModel={setSelectedModel}
                  onSelectReasoning={setReasoningLevel}
                />
              </PromptInputTools>
              <PromptInputSubmit
                status={status}
                onStop={handleStop}
                disabled={!canInteract || (!isBusy && !hasComposerContent)}
              />
            </PromptInputFooter>
          </PromptInput>
        </div>
      </div>

      <AlertDialog
        open={pendingDeleteConversation !== null}
        onOpenChange={open => {
          if (!open) setPendingDeleteConversation(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.agent.deleteConversationConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.agent.deleteConversationConfirmDesc}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pendingDeleteConversation === null || deletingConversationId !== null}
              onClick={() => {
                if (pendingDeleteConversation) {
                  void deleteSavedConversation(pendingDeleteConversation.id)
                }
              }}
            >
              {t.common.delete}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
