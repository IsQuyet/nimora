'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowDownIcon, ArrowUpIcon, ExternalLinkIcon, Loader2Icon, PlusIcon, SaveIcon, Trash2Icon } from 'lucide-react'
import { MagneticButton } from '@/components/motion/magnetic-button'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useActionFeedback } from '@/hooks/useActionFeedback'
import { useBeforeUnload } from '@/hooks/useBeforeUnload'
import type { BalancedGridMaxCols } from '@/lib/balanced-grid'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import {
  HOME_DESKTOP_COLUMN_OPTIONS,
  expectedKindForSection,
  resolveSectionMaxColumns,
  type AdminHomeData,
  type AdminHomeItemSummary,
  type AdminHomeSectionState,
  type HomeSectionKey,
  type HomeSourceMode,
} from '../home-model'
import { saveHomeConfigAction } from '../server/actions/home'

function moveEntry<T>(list: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction
  if (target < 0 || target >= list.length) return list
  const next = [...list]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  return next
}

export function HomeAdmin({ initial }: { initial: AdminHomeData }) {
  const router = useRouter()
  const { t } = useI18n()
  const sectionTitles: Record<HomeSectionKey, string> = {
    writing: t.homeAdmin.sectionNameWriting,
    gallery: t.homeAdmin.sectionNameGallery,
    projects: t.homeAdmin.sectionNameProjects,
    experience: t.homeAdmin.sectionNameExperience,
  }
  const sectionHints: Record<HomeSectionKey, string> = {
    writing: t.homeAdmin.hintWriting,
    gallery: t.homeAdmin.hintGallery,
    projects: t.homeAdmin.hintProjects,
    experience: t.homeAdmin.hintExperience,
  }
  const [sections, setSections] = useState<AdminHomeSectionState[]>(initial.sections)
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(initial.sections))
  const [selectedAddIds, setSelectedAddIds] = useState<Partial<Record<'writing' | 'gallery', string>>>({})
  const [saving, setSaving] = useState(false)
  const { feedback, notify: reportFeedback, clear: clearFeedback } = useActionFeedback()
  const isDirty = JSON.stringify(sections) !== savedSnapshot

  useBeforeUnload(isDirty)

  const writingSection = sections.find(section => section.sectionKey === 'writing')!
  const fullWidthSections = sections.filter(section => section.sectionKey !== 'writing')

  function updateSection(sectionKey: HomeSectionKey, updater: (section: AdminHomeSectionState) => AdminHomeSectionState) {
    setSections(previous => previous.map(section => (
      section.sectionKey === sectionKey ? updater(section) : section
    )))
    clearFeedback()
  }

  function moveFullWidthSection(index: number, direction: -1 | 1) {
    const target = index + direction
    if (target < 0 || target >= fullWidthSections.length) return
    const reordered = moveEntry(fullWidthSections, index, direction)
    setSections([writingSection, ...reordered])
    clearFeedback()
  }

  function addDynamicItem(sectionKey: 'writing' | 'gallery') {
    const section = sections.find(entry => entry.sectionKey === sectionKey)
    if (!section) return

    const existingIds = new Set(section.items.map(item => item.itemId))
    const pool = sectionKey === 'writing' ? initial.availablePosts : initial.availableGallery
    const chosenId = selectedAddIds[sectionKey] || pool.find(entry => !existingIds.has(entry.id))?.id
    if (!chosenId || existingIds.has(chosenId)) return

    const entry = pool.find(item => item.id === chosenId)
    if (!entry) return

    const newItem: AdminHomeItemSummary = {
      itemKind: expectedKindForSection(sectionKey),
      itemId: entry.id,
      label: entry.title,
      subtitle: sectionKey === 'writing' ? t.homeAdmin.publishedPostSubtitle : t.homeAdmin.publishedPhotoSubtitle,
      visible: true,
      available: true,
    }

    updateSection(sectionKey, current => ({
      ...current,
      items: [...current.items, newItem],
    }))
    setSelectedAddIds(previous => ({ ...previous, [sectionKey]: '' }))
  }

  async function handleSave() {
    if (saving) return
    setSaving(true)
    clearFeedback()
    try {
      const normalized = [writingSection, ...fullWidthSections].map((section, index) => ({
        sectionKey: section.sectionKey,
        title: section.title,
        visible: section.visible,
        sortOrder: index,
        sourceMode: section.sourceMode,
        maxItems: Number.isFinite(section.maxItems) ? Math.min(12, Math.max(1, section.maxItems)) : 4,
        maxColumns: resolveSectionMaxColumns(section.sectionKey, section.maxColumns),
        items: section.items.map(item => ({
          itemKind: item.itemKind,
          itemId: item.itemId,
          visible: item.visible,
        })),
      }))
      const result = await saveHomeConfigAction({ sections: normalized })
      if (result.status === 'success') {
        setSavedSnapshot(JSON.stringify(sections))
        reportFeedback({ status: 'success', message: t.homeAdmin.savedFeedback })
        router.refresh()
      } else {
        reportFeedback({
          status: 'error',
          message: result.message,
          signInRequired: 'signInRequired' in result ? result.signInRequired : undefined,
        })
      }
    } catch {
      reportFeedback({ status: 'error', message: t.homeAdmin.saveErrorFeedback })
    } finally {
      setSaving(false)
    }
  }

  function renderSectionCard(section: AdminHomeSectionState, fullWidthIndex?: number) {
    const isDynamic = section.sectionKey === 'writing' || section.sectionKey === 'gallery'
    const existingIds = new Set(section.items.map(item => item.itemId))
    const availablePool = section.sectionKey === 'writing'
      ? initial.availablePosts.filter(post => !existingIds.has(post.id))
      : section.sectionKey === 'gallery'
        ? initial.availableGallery.filter(photo => !existingIds.has(photo.id))
        : []
    const currentAddId = (section.sectionKey === 'writing' || section.sectionKey === 'gallery')
      ? (selectedAddIds[section.sectionKey] || availablePool[0]?.id || '')
      : ''

    return (
      <section
        key={section.sectionKey}
        aria-labelledby={`home-section-${section.sectionKey}`}
        className="space-y-4 rounded-xl border border-border p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h2 id={`home-section-${section.sectionKey}`} className="text-lg font-medium">
                {sectionTitles[section.sectionKey]}
              </h2>
              <div className="flex items-center gap-2">
                <Checkbox
                  id={`home-section-visible-${section.sectionKey}`}
                  checked={section.visible}
                  onCheckedChange={checked => updateSection(section.sectionKey, current => ({
                    ...current,
                    visible: checked === true,
                  }))}
                />
                <Label
                  htmlFor={`home-section-visible-${section.sectionKey}`}
                  className="cursor-pointer font-normal text-muted-foreground"
                >
                  {t.homeAdmin.showOnHomepage}
                </Label>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">{sectionHints[section.sectionKey]}</p>
          </div>

          {typeof fullWidthIndex === 'number' && (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={t.homeAdmin.moveSectionUp(section.sectionKey)}
                disabled={fullWidthIndex === 0}
                onClick={() => moveFullWidthSection(fullWidthIndex, -1)}
              >
                <ArrowUpIcon />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={t.homeAdmin.moveSectionDown(section.sectionKey)}
                disabled={fullWidthIndex === fullWidthSections.length - 1}
                onClick={() => moveFullWidthSection(fullWidthIndex, 1)}
              >
                <ArrowDownIcon />
              </Button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className={isDynamic && typeof fullWidthIndex === 'number' ? 'space-y-1.5 sm:col-span-4' : 'space-y-1.5 sm:col-span-6'}>
            <Label htmlFor={`home-title-${section.sectionKey}`}>{t.homeAdmin.headingLabel}</Label>
            <Input
              id={`home-title-${section.sectionKey}`}
              value={section.title}
              onChange={event => updateSection(section.sectionKey, current => ({
                ...current,
                title: event.target.value,
              }))}
            />
          </div>

          <div className={!isDynamic && typeof fullWidthIndex === 'number' ? 'space-y-1.5 sm:col-span-3' : 'space-y-1.5 sm:col-span-2'}>
            <Label htmlFor={`home-max-${section.sectionKey}`}>{t.homeAdmin.maxItemsLabel}</Label>
            <Input
              id={`home-max-${section.sectionKey}`}
              type="number"
              min={1}
              max={12}
              value={section.maxItems}
              onChange={event => {
                const value = Number.parseInt(event.target.value, 10)
                updateSection(section.sectionKey, current => ({
                  ...current,
                  maxItems: Number.isNaN(value) ? 1 : Math.min(12, Math.max(1, value)),
                }))
              }}
            />
          </div>

          {typeof fullWidthIndex === 'number' && (
            <div className={isDynamic ? 'space-y-1.5 sm:col-span-2' : 'space-y-1.5 sm:col-span-3'}>
              <Label htmlFor={`home-cols-${section.sectionKey}`}>{t.homeAdmin.maxColumnsLabel}</Label>
              <select
                id={`home-cols-${section.sectionKey}`}
                value={resolveSectionMaxColumns(section.sectionKey, section.maxColumns)}
                onChange={event => {
                  const next = Number.parseInt(event.target.value, 10) as BalancedGridMaxCols
                  updateSection(section.sectionKey, current => ({
                    ...current,
                    maxColumns: resolveSectionMaxColumns(section.sectionKey, next),
                  }))
                }}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30 [&_option]:bg-popover [&_option]:text-popover-foreground"
              >
                {HOME_DESKTOP_COLUMN_OPTIONS.map(option => (
                  <option key={option} value={option}>
                    {t.homeAdmin.columnCountOption(option)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isDynamic && (
            <div className="space-y-1.5 sm:col-span-4">
              <Label htmlFor={`home-mode-${section.sectionKey}`}>{t.homeAdmin.selectionModeLabel}</Label>
              <select
                id={`home-mode-${section.sectionKey}`}
                value={section.sourceMode}
                onChange={event => updateSection(section.sectionKey, current => ({
                  ...current,
                  sourceMode: event.target.value as HomeSourceMode,
                }))}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30 [&_option]:bg-popover [&_option]:text-popover-foreground"
              >
                <option value="latest">{t.homeAdmin.modeLatest}</option>
                <option value="manual">{t.homeAdmin.modeManual}</option>
              </select>
            </div>
          )}
        </div>

        <div className="space-y-3 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">
              {isDynamic ? t.homeAdmin.curatedEntries : t.homeAdmin.entries} ({section.items.length})
            </p>
            {isDynamic && section.sourceMode === 'latest' && (
              <p className="text-xs text-muted-foreground">
                {t.homeAdmin.latestModeNotice(section.maxItems)}
              </p>
            )}
          </div>

          {section.items.length > 0 ? (
            <ul aria-label={t.homeAdmin.entriesListAria(section.sectionKey)} className="divide-y divide-border rounded-lg border">
              {section.items.map((item, itemIndex) => (
                <li key={item.itemId} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium">{item.label}</span>
                      {!item.available && (
                        <span className="shrink-0 text-xs text-destructive">{t.homeAdmin.unpublishedBadge}</span>
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{item.subtitle}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <div className="mr-2 flex items-center gap-1.5">
                      <Checkbox
                        id={`home-item-visible-${section.sectionKey}-${item.itemId}`}
                        checked={item.visible}
                        onCheckedChange={checked => updateSection(section.sectionKey, current => ({
                          ...current,
                          items: current.items.map(entry => (
                            entry.itemId === item.itemId ? { ...entry, visible: checked === true } : entry
                          )),
                        }))}
                      />
                      <Label
                        htmlFor={`home-item-visible-${section.sectionKey}-${item.itemId}`}
                        className="cursor-pointer font-normal text-muted-foreground"
                      >
                        {t.homeAdmin.showEntry}
                      </Label>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t.homeAdmin.moveEntryUp(item.label)}
                      disabled={itemIndex === 0}
                      onClick={() => updateSection(section.sectionKey, current => ({
                        ...current,
                        items: moveEntry(current.items, itemIndex, -1),
                      }))}
                    >
                      <ArrowUpIcon />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t.homeAdmin.moveEntryDown(item.label)}
                      disabled={itemIndex === section.items.length - 1}
                      onClick={() => updateSection(section.sectionKey, current => ({
                        ...current,
                        items: moveEntry(current.items, itemIndex, 1),
                      }))}
                    >
                      <ArrowDownIcon />
                    </Button>
                    {isDynamic && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t.homeAdmin.removeEntry(item.label)}
                        onClick={() => updateSection(section.sectionKey, current => ({
                          ...current,
                          items: current.items.filter(entry => entry.itemId !== item.itemId),
                        }))}
                      >
                        <Trash2Icon />
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              {isDynamic ? t.homeAdmin.noManualEntries : t.homeAdmin.noSiteEntries}
            </p>
          )}

          {isDynamic && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <select
                aria-label={t.homeAdmin.chooseEntryAria(section.sectionKey)}
                value={currentAddId}
                disabled={availablePool.length === 0}
                onChange={event => setSelectedAddIds(previous => ({
                  ...previous,
                  [section.sectionKey]: event.target.value,
                }))}
                className="h-9 min-w-56 flex-1 rounded-md border border-input bg-transparent px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 dark:bg-input/30 [&_option]:bg-popover [&_option]:text-popover-foreground"
              >
                {availablePool.length === 0 ? (
                  <option value="">{t.homeAdmin.noMorePublished}</option>
                ) : (
                  availablePool.map(entry => (
                    <option key={entry.id} value={entry.id}>
                      {entry.title}
                    </option>
                  ))
                )}
              </select>
              <Button
                type="button"
                variant="outline"
                disabled={!currentAddId}
                onClick={() => addDynamicItem(section.sectionKey as 'writing' | 'gallery')}
              >
                <PlusIcon />
                {t.homeAdmin.addEntryBtn}
              </Button>
            </div>
          )}
        </div>
      </section>
    )
  }

  return (
    <div className="space-y-6">
      <div className="space-y-6">
        {renderSectionCard(writingSection)}
        {fullWidthSections.map((section, index) => renderSectionCard(section, index))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-6">
        <div className="space-y-1 text-sm">
          {feedback && (
            <div
              role={feedback.status === 'error' ? 'alert' : 'status'}
              className={feedback.status === 'error' ? 'text-destructive' : 'text-foreground'}
            >
              <p>{feedback.message}</p>
              {feedback.signInRequired && (
                <a href={routes.admin.login} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                  {t.posts.signInNewTab}
                </a>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <MagneticButton asChild variant="outline">
            <Link href={routes.home}>
              <ExternalLinkIcon />
              {t.homeAdmin.viewHomepage}
            </Link>
          </MagneticButton>
          <MagneticButton type="button" disabled={saving} onClick={() => { void handleSave() }}>
            {saving ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
            {saving ? t.homeAdmin.savingBtn : t.homeAdmin.saveHomepageBtn}
          </MagneticButton>
        </div>
      </div>
    </div>
  )
}
