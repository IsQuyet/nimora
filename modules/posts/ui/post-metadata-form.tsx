'use client'

import { useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { CheckIcon, ImagePlusIcon, RotateCcwIcon, UploadIcon, XIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { createUuid } from '@/lib/uuid'
import { cn } from '@/lib/utils'
import { mediaImageFormats } from '@/modules/media/model'
import { listReadyMediaAction, type ReadyMediaOption } from '@/modules/media/server/actions/list'
import { uploadMediaFile } from '@/modules/media/upload-client'
import { isValidCoverImage, type PostContent } from '../model'

type PostMetadataFormProps = {
  prefix: string
  value: PostContent
  onChange: (patch: Partial<PostContent>) => void
}

const ALLOWED_COVER_MIME = new Set<string>(mediaImageFormats.map(item => item.mediaType))

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

function fromDatetimeLocalValue(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const parsed = new Date(trimmed)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

export function PostMetadataForm({ prefix, value, onChange }: PostMetadataFormProps) {
  const { t } = useI18n()
  const [tagDraft, setTagDraft] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerLoading, setPickerLoading] = useState(false)
  const [pickerItems, setPickerItems] = useState<ReadyMediaOption[]>([])
  const [coverError, setCoverError] = useState<string | null>(null)
  const [uploadingCover, setUploadingCover] = useState(false)

  function commitTags(raw: string) {
    const parts = raw
      .split(',')
      .map(item => item.trim())
      .filter(Boolean)
    if (parts.length === 0) return

    const next = [...value.tags]
    for (const part of parts) {
      if (part.length > 40) continue
      if (next.includes(part)) continue
      if (next.length >= 20) break
      next.push(part)
    }
    onChange({ tags: next })
    setTagDraft('')
  }

  function handleTagKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      commitTags(tagDraft)
    } else if (event.key === 'Backspace' && !tagDraft && value.tags.length > 0) {
      onChange({ tags: value.tags.slice(0, -1) })
    }
  }

  async function toggleMediaPicker() {
    if (pickerOpen) {
      setPickerOpen(false)
      return
    }
    setPickerOpen(true)
    setPickerLoading(true)
    setCoverError(null)
    try {
      const res = await listReadyMediaAction()
      if (res.status === 'success') {
        setPickerItems(res.items)
      } else {
        setCoverError(res.message)
      }
    } catch {
      setCoverError(t.common.tryAgain)
    } finally {
      setPickerLoading(false)
    }
  }

  async function handleCoverUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0] ?? null
    event.currentTarget.value = ''
    if (!file) return
    if (!ALLOWED_COVER_MIME.has(file.type)) {
      setCoverError(t.editor.unsupportedImageType)
      return
    }
    setUploadingCover(true)
    setCoverError(null)
    try {
      const uploaded = await uploadMediaFile({ id: createUuid(), file })
      onChange({ coverImage: routes.media(uploaded.id) })
      setPickerOpen(false)
    } catch (cause) {
      setCoverError(cause instanceof Error ? cause.message : t.editor.uploadImageFailed)
    } finally {
      setUploadingCover(false)
    }
  }

  const showPreview = Boolean(value.coverImage && isValidCoverImage(value.coverImage))

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-title`}>
          {t.editor.titleLabel}
        </Label>
        <Input
          id={`${prefix}-title`}
          name="title"
          value={value.title}
          onChange={event => onChange({ title: event.target.value })}
          placeholder={t.editor.titlePlaceholder}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-description`}>
          {t.editor.descriptionLabel}
        </Label>
        <Textarea
          id={`${prefix}-description`}
          name="description"
          rows={2}
          value={value.description}
          onChange={event => onChange({ description: event.target.value })}
          placeholder={t.editor.descriptionPlaceholder}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${prefix}-category`}>
            {t.posts.categoryLabel}
          </Label>
          <Input
            id={`${prefix}-category`}
            name="category"
            value={value.category}
            onChange={event => onChange({ category: event.target.value })}
            placeholder={t.posts.categoryPlaceholder}
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`${prefix}-publish-time`}>
              {t.posts.publishTimeLabel}
            </Label>
            {value.customPublishedAt && (
              <Button
                type="button"
                variant="quiet"
                size="text"
                onClick={() => onChange({ customPublishedAt: null })}
                className="text-sm"
              >
                <RotateCcwIcon className="size-4" />
                {t.posts.publishTimeReset}
              </Button>
            )}
          </div>
          <Input
            id={`${prefix}-publish-time`}
            name="customPublishedAt"
            type="datetime-local"
            value={toDatetimeLocalValue(value.customPublishedAt)}
            onChange={event => onChange({ customPublishedAt: fromDatetimeLocalValue(event.target.value) })}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${prefix}-tags`}>
          {t.posts.tagsLabel}
        </Label>
        {value.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {value.tags.map(tag => (
              <Badge
                key={tag}
                variant="outline"
                className="gap-1 py-0.5 pr-1.5 pl-3 text-sm font-normal"
              >
                <span>{tag}</span>
                <button
                  type="button"
                  aria-label={t.posts.removeTagLabel(tag)}
                  onClick={() => onChange({ tags: value.tags.filter(item => item !== tag) })}
                  className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors outline-offset-1 outline-ring hover:bg-accent hover:text-foreground focus-visible:outline-2"
                >
                  <XIcon className="size-3.5" />
                </button>
              </Badge>
            ))}
          </div>
        )}
        <Input
          id={`${prefix}-tags`}
          value={tagDraft}
          onChange={event => setTagDraft(event.target.value)}
          onKeyDown={handleTagKeyDown}
          onBlur={() => commitTags(tagDraft)}
          placeholder={t.posts.tagsPlaceholder}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${prefix}-cover-image`}>
          {t.posts.coverImageLabel}
        </Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id={`${prefix}-cover-image`}
            name="coverImage"
            value={value.coverImage}
            onChange={event => onChange({ coverImage: event.target.value })}
            placeholder={t.posts.coverImagePlaceholder}
            className="min-w-48 flex-1"
          />
          <Button type="button" size="sm" variant="outline" onClick={() => void toggleMediaPicker()}>
            <ImagePlusIcon />
            {t.posts.chooseCoverFromMedia}
          </Button>
          <Button
            asChild
            size="sm"
            variant="outline"
            disabled={uploadingCover}
            className="has-focus-visible:outline-2"
          >
            <label className="cursor-pointer">
              <UploadIcon />
              <span>{t.posts.uploadCoverBtn}</span>
              <input
                type="file"
                className="sr-only"
                accept={mediaImageFormats.map(item => item.mediaType).join(',')}
                disabled={uploadingCover}
                onChange={event => void handleCoverUpload(event)}
              />
            </label>
          </Button>
          {value.coverImage && (
            <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ coverImage: '' })}>
              <XIcon />
              {t.posts.clearCoverBtn}
            </Button>
          )}
        </div>

        {coverError && (
          <p role="alert" className="text-sm text-destructive">
            {coverError}
          </p>
        )}

        {showPreview && (
          <img
            src={value.coverImage}
            alt=""
            className="mt-1 h-28 w-48 rounded-lg border border-border bg-muted object-cover"
          />
        )}

        {pickerOpen && (
          <div className="mt-2 rounded-lg border border-border bg-background p-3">
            {pickerLoading ? (
              <div aria-busy="true" className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                {Array.from({ length: 5 }).map((_, index) => (
                  <Skeleton key={index} className="aspect-square w-full rounded-lg" />
                ))}
              </div>
            ) : pickerItems.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t.posts.noReadyMedia}</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                {pickerItems.map(item => {
                  const mediaUrl = routes.media(item.id)
                  const selected = value.coverImage === mediaUrl
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        onChange({ coverImage: mediaUrl })
                        setPickerOpen(false)
                      }}
                      className={cn(
                        'group relative cursor-pointer overflow-hidden rounded-lg border text-left transition-colors outline-offset-2 outline-ring focus-visible:outline-2',
                        selected
                          ? 'border-foreground bg-accent/30 ring-2 ring-foreground'
                          : 'border-border hover:border-foreground/60',
                      )}
                      title={item.originalName}
                    >
                      <img src={mediaUrl} alt={item.originalName} className="aspect-square w-full bg-muted object-cover" />
                      {selected && (
                        <span className="absolute top-1.5 right-1.5 inline-flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs">
                          <CheckIcon className="size-3.5" aria-hidden="true" />
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
