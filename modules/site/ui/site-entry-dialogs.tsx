'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useI18n } from '@/lib/i18n'
import type { ProjectEntry, WorkExperienceEntry } from '../site-model'

export function ProjectEntryDialog({
  open,
  mode,
  initial,
  onClose,
  onApply,
}: {
  open: boolean
  mode: 'add' | 'edit'
  initial: ProjectEntry | null
  onClose: () => void
  onApply: (entry: ProjectEntry) => void
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useState<ProjectEntry>(
    () =>
      initial ?? {
        id: '',
        name: '',
        description: '',
        link: '',
        video: '',
      },
  )

  return (
    <Dialog open={open} onOpenChange={nextOpen => { if (!nextOpen) onClose() }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {mode === 'add' ? t.siteSettings.addProjectTitle : t.siteSettings.editProjectTitle}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="project-dialog-id">{t.siteSettings.fieldId}</Label>
              <Input
                id="project-dialog-id"
                value={draft.id}
                onChange={event => setDraft(current => ({ ...current, id: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-dialog-name">{t.siteSettings.fieldName}</Label>
              <Input
                id="project-dialog-name"
                value={draft.name}
                onChange={event => setDraft(current => ({ ...current, name: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-dialog-link">{t.siteSettings.fieldLink}</Label>
              <Input
                id="project-dialog-link"
                value={draft.link}
                onChange={event => setDraft(current => ({ ...current, link: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-dialog-video">{t.siteSettings.fieldPreviewVideo}</Label>
              <Input
                id="project-dialog-video"
                value={draft.video}
                onChange={event => setDraft(current => ({ ...current, video: event.target.value }))}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="project-dialog-desc">{t.siteSettings.fieldDescription}</Label>
            <Input
              id="project-dialog-desc"
              value={draft.description}
              onChange={event => setDraft(current => ({ ...current, description: event.target.value }))}
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="button" onClick={() => onApply(draft)}>
            {t.siteSettings.doneBtn}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ExperienceEntryDialog({
  open,
  mode,
  initial,
  onClose,
  onApply,
}: {
  open: boolean
  mode: 'add' | 'edit'
  initial: WorkExperienceEntry | null
  onClose: () => void
  onApply: (entry: WorkExperienceEntry) => void
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useState<WorkExperienceEntry>(
    () =>
      initial ?? {
        id: '',
        company: '',
        title: '',
        start: '',
        end: 'Present',
        link: '',
      },
  )

  return (
    <Dialog open={open} onOpenChange={nextOpen => { if (!nextOpen) onClose() }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {mode === 'add' ? t.siteSettings.addExperienceTitle : t.siteSettings.editExperienceTitle}
          </DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-3 py-1 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="exp-dialog-id">{t.siteSettings.fieldId}</Label>
            <Input
              id="exp-dialog-id"
              value={draft.id}
              onChange={event => setDraft(current => ({ ...current, id: event.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="exp-dialog-company">{t.siteSettings.fieldCompany}</Label>
            <Input
              id="exp-dialog-company"
              value={draft.company}
              onChange={event => setDraft(current => ({ ...current, company: event.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="exp-dialog-title">{t.siteSettings.fieldTitle}</Label>
            <Input
              id="exp-dialog-title"
              value={draft.title}
              onChange={event => setDraft(current => ({ ...current, title: event.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="exp-dialog-link">{t.siteSettings.fieldLink}</Label>
            <Input
              id="exp-dialog-link"
              value={draft.link}
              onChange={event => setDraft(current => ({ ...current, link: event.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="exp-dialog-start">{t.siteSettings.fieldStart}</Label>
            <Input
              id="exp-dialog-start"
              value={draft.start}
              onChange={event => setDraft(current => ({ ...current, start: event.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="exp-dialog-end">{t.siteSettings.fieldEnd}</Label>
            <Input
              id="exp-dialog-end"
              value={draft.end}
              onChange={event => setDraft(current => ({ ...current, end: event.target.value }))}
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="button" onClick={() => onApply(draft)}>
            {t.siteSettings.doneBtn}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
