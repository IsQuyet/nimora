'use client'

import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { CheckIcon, ImagePlusIcon, Loader2Icon, RotateCwIcon, UploadIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { createUuid } from '@/lib/uuid'
import type { MarkdownImageInsertion } from '@/modules/markdown/ui/editor'
import { formatMarkdownImage, mediaImageFormats, MAX_MEDIA_UPLOAD_BYTES, MAX_MEDIA_IMAGE_PIXELS } from '../model'
import { uploadMediaFile } from '../upload-client'

type MarkdownImageUploadProps = {
  prepareInsertion: () => MarkdownImageInsertion | null
}

export function MarkdownImageUpload({ prepareInsertion }: MarkdownImageUploadProps) {
  const { t } = useI18n()
  const [file, setFile] = useState<File | null>(null)
  const [uploadId, setUploadId] = useState<string | null>(null)
  const [uploadedMarkdown, setUploadedMarkdown] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const insertion = useRef<MarkdownImageInsertion | null>(null)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => {
    request.current?.abort()
    insertion.current?.release()
  }, [])

  function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.currentTarget.files?.[0] ?? null
    event.currentTarget.value = ''
    insertion.current?.release()
    insertion.current = null
    setFile(selected)
    setUploadId(selected ? createUuid() : null)
    setUploadedMarkdown(null)
    setError(null)
  }

  function finishInsertion() {
    insertion.current?.release()
    insertion.current = null
    setFile(null)
    setUploadId(null)
    setUploadedMarkdown(null)
    setError(null)
  }

  async function upload() {
    if (!file || !uploadId || busy || uploadedMarkdown) return
    insertion.current ??= prepareInsertion()
    if (!insertion.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError(null)
    try {
      const uploaded = await uploadMediaFile({ id: uploadId, file, signal: controller.signal })
      if (controller.signal.aborted) return
      const markdown = formatMarkdownImage(uploaded.id, uploaded.originalName)
      if (insertion.current?.insert(markdown)) {
        finishInsertion()
      } else {
        setUploadedMarkdown(markdown)
        setError(t.mediaAdmin.uploadInsertedChangedError)
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : t.mediaAdmin.uploadFailedRetry)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  function insertUploaded() {
    if (!uploadedMarkdown) return
    const target = prepareInsertion()
    if (target?.insert(uploadedMarkdown)) finishInsertion()
    target?.release()
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Button asChild className="has-focus-visible:outline-2">
        <label className="cursor-pointer">
          <ImagePlusIcon />
          <span>{file ? t.mediaAdmin.chooseAnotherImage : t.mediaAdmin.addImage}</span>
          <input
            aria-label={t.mediaAdmin.chooseImageAria}
            className="sr-only"
            type="file"
            accept={mediaImageFormats.map(format => format.mediaType).join(',')}
            disabled={busy}
            onChange={selectFile}
          />
        </label>
      </Button>
      {file && (
        <>
          <span className="max-w-48 truncate text-sm text-muted-foreground">{file.name}</span>
          <Button type="button" disabled={busy} aria-busy={busy} onClick={() => {
            if (uploadedMarkdown) insertUploaded()
            else void upload()
          }}>
            {busy ? (
              <Loader2Icon className="animate-spin" />
            ) : uploadedMarkdown ? (
              <CheckIcon />
            ) : error ? (
              <RotateCwIcon />
            ) : (
              <UploadIcon />
            )}
            <span>
              {busy ? t.mediaAdmin.uploading : uploadedMarkdown ? t.mediaAdmin.insertUploadedImage : error ? t.mediaAdmin.retryUpload : t.mediaAdmin.uploadAndInsert}
            </span>
          </Button>
        </>
      )}
      {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
      <p className="w-full text-xs text-muted-foreground">
        {t.mediaAdmin.uploadLimitHint(MAX_MEDIA_UPLOAD_BYTES / 1024 / 1024, MAX_MEDIA_IMAGE_PIXELS / 1_000_000)}
      </p>
    </div>
  )
}
