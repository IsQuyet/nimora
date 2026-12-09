'use client'

import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { ImagePlusIcon, Link2Icon, RotateCwIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { createUuid } from '@/lib/uuid'
import { cn } from '@/lib/utils'
import type { MarkdownImageInsertion } from '@/modules/markdown/ui/editor'
import { formatMarkdownImage, MAX_MEDIA_IMAGE_PIXELS, MAX_MEDIA_UPLOAD_BYTES, mediaImageFormats } from '@/modules/media/model'
import { listReadyMediaAction, type ReadyMediaOption } from '@/modules/media/server/actions/list'
import { uploadMediaFile } from '@/modules/media/upload-client'

type PostImageDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  prepareInsertion: () => MarkdownImageInsertion | null
}

const ALLOWED_IMAGE_MIME = new Set<string>(mediaImageFormats.map(item => item.mediaType))

/**
 * 编辑器内收的图片插入弹窗：支持选本地图片自动上传（含断点失败重试）、媒体库已有图片选择、以及粘贴外链图片 URL。
 * 彻底取代正文外部左下角的传图控件区域。
 */
export function PostImageDialog({ open, onOpenChange, prepareInsertion }: PostImageDialogProps) {
  const { t } = useI18n()
  const [file, setFile] = useState<File | null>(null)
  const [uploadId, setUploadId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [urlInput, setUrlInput] = useState('')
  const [altInput, setAltInput] = useState('')
  const [mediaItems, setMediaItems] = useState<ReadyMediaOption[]>([])
  const [loadingMedia, setLoadingMedia] = useState(false)

  const insertionRef = useRef<MarkdownImageInsertion | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    void (async () => {
      setError(null)
      setLoadingMedia(true)
      try {
        const result = await listReadyMediaAction()
        if (!cancelled && result.status === 'success') setMediaItems(result.items)
      } catch {
        // 媒体列表加载失败时仍可通过直传或 URL 插图，不阻断弹窗
      } finally {
        if (!cancelled) setLoadingMedia(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [open])

  useEffect(() => () => {
    abortRef.current?.abort()
    insertionRef.current?.release()
  }, [])

  function insertMarkdown(markdown: string) {
    const target = insertionRef.current ?? prepareInsertion()
    if (!target) {
      setError(t.editor.uploadImageFailed)
      return false
    }
    const ok = target.insert(markdown)
    target.release()
    insertionRef.current = null
    if (!ok) {
      setError(t.mediaAdmin.uploadInsertedChangedError)
      return false
    }
    setFile(null)
    setUploadId(null)
    setUrlInput('')
    setAltInput('')
    setError(null)
    onOpenChange(false)
    return true
  }

  async function runUpload(selectedFile: File, id: string) {
    if (busy) return
    if (!ALLOWED_IMAGE_MIME.has(selectedFile.type)) {
      setError(t.editor.unsupportedImageType)
      return
    }
    insertionRef.current ??= prepareInsertion()
    const controller = new AbortController()
    abortRef.current = controller
    setBusy(true)
    setError(null)
    try {
      const uploaded = await uploadMediaFile({ id, file: selectedFile, signal: controller.signal })
      if (controller.signal.aborted) return
      insertMarkdown(formatMarkdownImage(uploaded.id, uploaded.originalName))
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : t.mediaAdmin.uploadFailedRetry)
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.currentTarget.files?.[0] ?? null
    event.currentTarget.value = ''
    if (!selected) return
    const nextId = createUuid()
    setFile(selected)
    setUploadId(nextId)
    void runUpload(selected, nextId)
  }

  function handleUrlInsert() {
    const trimmed = urlInput.trim()
    if (!trimmed) return
    const safeAlt = altInput.trim().replaceAll('[', '').replaceAll(']', '')
    insertMarkdown(`![${safeAlt}](${trimmed})`)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t.editor.imageDialogTitle}</DialogTitle>
          <DialogDescription>{t.editor.imageDialogDesc}</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                asChild
                size="sm"
                variant="default"
                disabled={busy}
                className="has-focus-visible:outline-2"
              >
                <label className="cursor-pointer">
                  <ImagePlusIcon />
                  <span>{busy ? t.mediaAdmin.uploading : t.editor.imageUploadBtn}</span>
                  <input
                    aria-label={t.mediaAdmin.chooseImageAria}
                    type="file"
                    className="sr-only"
                    accept={mediaImageFormats.map(item => item.mediaType).join(',')}
                    disabled={busy}
                    onChange={handleFileChange}
                  />
                </label>
              </Button>
              {file && error && uploadId && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void runUpload(file, uploadId)}
                >
                  <RotateCwIcon />
                  {t.mediaAdmin.retryUpload}
                </Button>
              )}
              {file && (
                <span className="max-w-48 truncate text-sm text-muted-foreground">{file.name}</span>
              )}
            </div>
            <p className="text-xs text-muted-foreground sm:text-sm">
              {t.mediaAdmin.uploadLimitHint(MAX_MEDIA_UPLOAD_BYTES / 1024 / 1024, MAX_MEDIA_IMAGE_PIXELS / 1_000_000)}
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="editor-image-url">
              {t.editor.imageUrlLabel}
            </Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="editor-image-url"
                value={urlInput}
                onChange={event => setUrlInput(event.target.value)}
                placeholder={t.posts.coverImagePlaceholder}
                className="flex-1"
              />
              <Input
                aria-label={t.editor.imageAltLabel}
                value={altInput}
                onChange={event => setAltInput(event.target.value)}
                placeholder={t.editor.imageAltPlaceholder}
                className="sm:w-40"
              />
              <Button
                type="button"
                variant="outline"
                disabled={!urlInput.trim()}
                onClick={handleUrlInsert}
              >
                <Link2Icon />
                {t.editor.insertBtn}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-muted-foreground">{t.posts.chooseCoverFromMedia}</p>
            {loadingMedia ? (
              <p className="text-sm text-muted-foreground">{t.common.loading}</p>
            ) : mediaItems.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t.posts.noReadyMedia}</p>
            ) : (
              <div className="grid max-h-48 grid-cols-4 gap-2 overflow-y-auto p-0.5">
                {mediaItems.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    title={item.originalName}
                    onClick={() => insertMarkdown(formatMarkdownImage(item.id, item.originalName))}
                    className={cn(
                      'cursor-pointer overflow-hidden rounded-lg border border-border bg-muted transition-colors outline-offset-2 outline-ring hover:border-foreground focus-visible:outline-2',
                    )}
                  >
                    <img
                      src={routes.media(item.id)}
                      alt={item.originalName}
                      className="aspect-square w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            <XIcon />
            {t.editor.cancelBtn}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
