'use client'

import { useMemo, useState, type ChangeEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ExternalLinkIcon,
  EyeOffIcon,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  SaveIcon,
  SendIcon,
  Trash2Icon,
  UploadIcon,
} from 'lucide-react'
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useActionFeedback } from '@/hooks/useActionFeedback'
import { useBeforeUnload } from '@/hooks/useBeforeUnload'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { createUuid } from '@/lib/uuid'
import { mediaImageFormats, type MediaAsset } from '@/modules/media/model'
import { uploadMediaFile } from '@/modules/media/upload-client'
import type { GalleryItem, GalleryStatus } from '../model'
import {
  deleteGalleryItemAction,
  saveGalleryItemAction,
  setGalleryStatusAction,
} from '../server/actions/gallery'

type GalleryAdminProps = {
  items: GalleryItem[]
  assets: MediaAsset[]
}

export function GalleryAdmin({ items, assets }: GalleryAdminProps) {
  const router = useRouter()
  const { t, formatDate } = useI18n()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [uploadedAssets, setUploadedAssets] = useState<MediaAsset[]>([])
  const [selectedMediaId, setSelectedMediaId] = useState<string>(assets[0]?.id ?? '')
  const [title, setTitle] = useState('')
  const [caption, setCaption] = useState('')
  const [location, setLocation] = useState('')
  const [takenAt, setTakenAt] = useState('')
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [busyItemId, setBusyItemId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<GalleryItem | null>(null)
  const { notify: reportFeedback } = useActionFeedback()
  const isDirty =
    dialogOpen &&
    (title.trim().length > 0 ||
      caption.trim().length > 0 ||
      location.trim().length > 0 ||
      takenAt.trim().length > 0)

  useBeforeUnload(isDirty)

  const mediaOptions = useMemo(() => {
    const assetIds = new Set(assets.map(item => item.id))
    return [...uploadedAssets.filter(item => !assetIds.has(item.id)), ...assets]
  }, [assets, uploadedAssets])
  const mediaId =
    selectedMediaId && mediaOptions.some(item => item.id === selectedMediaId)
      ? selectedMediaId
      : (mediaOptions[0]?.id ?? '')
  const setMediaId = setSelectedMediaId
  const selectedMedia = mediaOptions.find(asset => asset.id === mediaId) ?? null

  function resetForm() {
    setEditingId(null)
    setTitle('')
    setCaption('')
    setLocation('')
    setTakenAt('')
    setDialogOpen(false)
  }

  function openAddDialog() {
    setEditingId(null)
    setMediaId(mediaOptions[0]?.id ?? '')
    setTitle('')
    setCaption('')
    setLocation('')
    setTakenAt('')
    setDialogOpen(true)
  }

  function startEdit(item: GalleryItem) {
    setEditingId(item.id)
    setMediaId(item.mediaId)
    setTitle(item.title)
    setCaption(item.caption)
    setLocation(item.location)
    setTakenAt(item.takenAt ?? '')
    setDialogOpen(true)
  }

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file || uploading) return

    setUploading(true)
    try {
      const uploaded = await uploadMediaFile({ id: createUuid(), file })
      const asset: MediaAsset = {
        id: uploaded.id,
        originalName: uploaded.originalName,
        mediaType: uploaded.mediaType,
        byteSize: file.size || 1,
        width: uploaded.width,
        height: uploaded.height,
        sha256: '0'.repeat(64),
        state: 'ready',
        createdAt: new Date().toISOString(),
      }
      setUploadedAssets(previous => [asset, ...previous.filter(entry => entry.id !== asset.id)])
      setMediaId(uploaded.id)
      if (!title.trim()) {
        const defaultTitle = uploaded.originalName.replace(/\.[^.]*$/, '').trim()
        if (defaultTitle) setTitle(defaultTitle)
      }
      reportFeedback({ status: 'success', message: t.mediaAdmin.galleryUploadedFeedback(uploaded.originalName) })
      router.refresh()
    } catch (error) {
      reportFeedback({
        status: 'error',
        message: error instanceof Error ? error.message : t.mediaAdmin.galleryUploadError,
      })
    } finally {
      setUploading(false)
    }
  }

  async function handleSave(status: GalleryStatus) {
    if (saving || uploading) return
    if (!mediaId) {
      reportFeedback({ status: 'error', message: t.mediaAdmin.gallerySelectFirst })
      return
    }
    setSaving(true)
    try {
      const result = await saveGalleryItemAction({
        ...(editingId ? { id: editingId } : {}),
        mediaId,
        title,
        caption,
        location,
        takenAt: takenAt.trim() || null,
        status,
      })
      if (result.status === 'success') {
        resetForm()
        reportFeedback({
          status: 'success',
          message: status === 'published' ? t.mediaAdmin.galleryPublished : t.mediaAdmin.galleryDraftSaved,
        })
        router.refresh()
      } else {
        reportFeedback({
          status: 'error',
          message: result.message,
          signInRequired: 'signInRequired' in result ? result.signInRequired : undefined,
        })
      }
    } catch {
      reportFeedback({ status: 'error', message: t.mediaAdmin.gallerySaveError })
    } finally {
      setSaving(false)
    }
  }

  async function handleToggleStatus(item: GalleryItem) {
    if (busyItemId) return
    const nextStatus: GalleryStatus = item.status === 'published' ? 'draft' : 'published'
    setBusyItemId(item.id)
    try {
      const result = await setGalleryStatusAction(item.id, nextStatus)
      if (result.status === 'success') {
        reportFeedback({
          status: 'success',
          message: nextStatus === 'published' ? t.mediaAdmin.galleryPublished : t.mediaAdmin.galleryMovedToDraft,
        })
        router.refresh()
      } else {
        reportFeedback({
          status: 'error',
          message: result.message,
          signInRequired: 'signInRequired' in result ? result.signInRequired : undefined,
        })
      }
    } catch {
      reportFeedback({ status: 'error', message: t.mediaAdmin.galleryStatusError })
    } finally {
      setBusyItemId(null)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || busyItemId) return
    const target = pendingDelete
    setPendingDelete(null)
    setBusyItemId(target.id)
    try {
      const result = await deleteGalleryItemAction(target.id)
      if (result.status === 'success') {
        if (editingId === target.id) resetForm()
        reportFeedback({ status: 'success', message: t.mediaAdmin.galleryRemoved })
        router.refresh()
      } else {
        reportFeedback({
          status: 'error',
          message: result.message,
          signInRequired: 'signInRequired' in result ? result.signInRequired : undefined,
        })
      }
    } catch {
      reportFeedback({ status: 'error', message: t.mediaAdmin.galleryDeleteError })
    } finally {
      setBusyItemId(null)
    }
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="gallery-list-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="gallery-list-heading" className="text-lg font-medium">
            {t.mediaAdmin.allPhotosHeading(items.length)}
          </h2>
          <Button type="button" size="sm" variant="outline" onClick={openAddDialog}>
            <PlusIcon />
            {t.mediaAdmin.addPhoto}
          </Button>
        </div>

        {items.length > 0 ? (
          <ul aria-label={t.mediaAdmin.galleryItemsAria} className="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3">
            {items.map(item => {
              const isBusy = busyItemId === item.id
              const isEditing = dialogOpen && editingId === item.id
              return (
                <li
                  key={item.id}
                  aria-current={isEditing ? 'true' : undefined}
                  className={
                    isEditing
                      ? 'flex flex-col gap-3 rounded-xl border border-foreground bg-accent/30 p-4 ring-1 ring-foreground transition-colors'
                      : 'flex flex-col gap-3 rounded-xl border border-border p-4 transition-colors'
                  }
                >
                  <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-muted">
                    <img
                      src={routes.media(item.mediaId)}
                      alt={item.title}
                      width={item.media.width}
                      height={item.media.height}
                      loading="lazy"
                      className="h-full w-full object-contain"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="truncate font-medium">{item.title}</h3>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {item.status === 'published' ? t.mediaAdmin.statusPublished : t.mediaAdmin.statusDraft}
                      </span>
                    </div>
                    {item.caption && (
                      <p className="line-clamp-2 text-sm text-muted-foreground">{item.caption}</p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {[
                        item.location || null,
                        item.takenAt ? formatDate(`${item.takenAt}T00:00:00Z`, 'medium') : null,
                        `${item.media.width}×${item.media.height}`,
                      ].filter(Boolean).join(' · ')}
                    </p>
                  </div>

                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
                    <div className="flex flex-wrap items-center gap-3">
                      <Button
                        type="button"
                        variant="quiet"
                        size="text"
                        aria-pressed={isEditing}
                        onClick={() => startEdit(item)}
                      >
                        <PencilIcon />
                        {t.mediaAdmin.actionEdit}
                      </Button>
                      <Button
                        type="button"
                        variant="quiet"
                        size="text"
                        disabled={isBusy}
                        onClick={() => { void handleToggleStatus(item) }}
                      >
                        {item.status === 'published' ? <EyeOffIcon /> : <SendIcon />}
                        {item.status === 'published' ? t.mediaAdmin.actionUnpublish : t.mediaAdmin.actionPublish}
                      </Button>
                      {item.status === 'published' && (
                        <Button asChild variant="quiet" size="text">
                          <Link href={routes.galleryItem(item.id)}>
                            <ExternalLinkIcon />
                            {t.mediaAdmin.actionView}
                          </Link>
                        </Button>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="quiet"
                      size="text"
                      disabled={isBusy}
                      onClick={() => setPendingDelete(item)}
                    >
                      <Trash2Icon />
                      {t.common.delete}
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-muted-foreground">{t.mediaAdmin.noGalleryPhotosYet}</p>
        )}
      </section>

      <Dialog
        open={dialogOpen}
        onOpenChange={open => {
          if (!open) resetForm()
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingId ? t.mediaAdmin.editPhoto : t.mediaAdmin.addPhoto}</DialogTitle>
            <DialogDescription>{t.mediaAdmin.editorHint}</DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
            <div className="space-y-4 md:col-span-5">
              <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border bg-muted">
                {selectedMedia ? (
                  <img
                    src={routes.media(selectedMedia.id)}
                    alt={selectedMedia.originalName}
                    width={selectedMedia.width}
                    height={selectedMedia.height}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <p className="px-4 text-center text-sm text-muted-foreground">{t.mediaAdmin.noImageSelected}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button asChild variant="outline" disabled={uploading} className="has-focus-visible:outline-2">
                  <label className="cursor-pointer">
                    <UploadIcon />
                    <span>{uploading ? t.mediaAdmin.uploading : t.mediaAdmin.uploadNewImage}</span>
                    <input
                      aria-label={t.mediaAdmin.uploadNewImage}
                      type="file"
                      accept={mediaImageFormats.map(format => format.mediaType).join(',')}
                      disabled={uploading}
                      onChange={handleFileSelect}
                      className="sr-only"
                    />
                  </label>
                </Button>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="gallery-media-select">{t.mediaAdmin.existingMediaAsset}</Label>
                <Select
                  value={mediaId || undefined}
                  disabled={mediaOptions.length === 0}
                  onValueChange={setMediaId}
                >
                  <SelectTrigger id="gallery-media-select" className="w-full">
                    <SelectValue placeholder={t.mediaAdmin.noUploadedMediaOption} />
                  </SelectTrigger>
                  <SelectContent>
                    {mediaOptions.map(asset => (
                      <SelectItem key={asset.id} value={asset.id}>
                        {asset.originalName} ({asset.width}×{asset.height})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-4 md:col-span-7">
              <div className="space-y-1.5">
                <Label htmlFor="gallery-title">{t.mediaAdmin.fieldTitle}</Label>
                <Input
                  id="gallery-title"
                  value={title}
                  onChange={event => setTitle(event.target.value)}
                  placeholder={t.mediaAdmin.titlePlaceholder}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="gallery-caption">{t.mediaAdmin.fieldCaption}</Label>
                <Textarea
                  id="gallery-caption"
                  rows={3}
                  value={caption}
                  onChange={event => setCaption(event.target.value)}
                  placeholder={t.mediaAdmin.captionPlaceholder}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="gallery-location">{t.mediaAdmin.fieldLocation}</Label>
                  <Input
                    id="gallery-location"
                    value={location}
                    onChange={event => setLocation(event.target.value)}
                    placeholder={t.mediaAdmin.locationPlaceholder}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="gallery-taken-at">{t.mediaAdmin.fieldTakenAt}</Label>
                  <Input
                    id="gallery-taken-at"
                    type="date"
                    value={takenAt}
                    onChange={event => setTakenAt(event.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <Button type="button" variant="outline" onClick={resetForm}>
                  {t.common.cancel}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving || uploading}
                  onClick={() => { void handleSave('draft') }}
                >
                  {saving ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
                  {saving ? t.mediaAdmin.saving : t.mediaAdmin.saveDraftBtn}
                </Button>
                <Button
                  type="button"
                  disabled={saving || uploading}
                  onClick={() => { void handleSave('published') }}
                >
                  {saving ? <Loader2Icon className="animate-spin" /> : <SendIcon />}
                  {saving ? t.mediaAdmin.saving : t.mediaAdmin.publishPhotoBtn}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={pendingDelete !== null} onOpenChange={open => { if (!open) setPendingDelete(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.mediaAdmin.deleteGalleryTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {t.mediaAdmin.deleteGalleryDesc(pendingDelete?.title ?? '')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction onClick={() => { void confirmDelete() }}>
              {t.common.delete}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
