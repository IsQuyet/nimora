'use client'

import { useState } from 'react'
import { ArrowDownIcon, ArrowUpIcon, CopyIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { BalancedGridMaxCols } from '@/lib/balanced-grid'
import { useI18n } from '@/lib/i18n'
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

function moveEntry<T>(list: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction
  if (target < 0 || target >= list.length) return list
  const next = [...list]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  return next
}

export type StaticSectionCrudHandlers = {
  onAdd: () => void
  onEdit: (itemId: string) => void
  onDuplicate: (itemId: string) => void
  onDelete: (itemId: string) => void
  onReorder: (nextIds: string[]) => void
}

export function HomeCurationSections({
  sections,
  availablePosts,
  availableGallery,
  onChange,
  projectHandlers,
  experienceHandlers,
}: {
  sections: AdminHomeSectionState[]
  availablePosts: AdminHomeData['availablePosts']
  availableGallery: AdminHomeData['availableGallery']
  onChange: (updater: (previous: AdminHomeSectionState[]) => AdminHomeSectionState[]) => void
  projectHandlers?: StaticSectionCrudHandlers
  experienceHandlers?: StaticSectionCrudHandlers
}) {
  const { t } = useI18n()
  const [selectedAddIds, setSelectedAddIds] = useState<Partial<Record<'writing' | 'gallery', string>>>({})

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

  const writingSection = sections.find(section => section.sectionKey === 'writing')!
  const fullWidthSections = sections.filter(section => section.sectionKey !== 'writing')

  function updateSection(
    sectionKey: HomeSectionKey,
    updater: (section: AdminHomeSectionState) => AdminHomeSectionState,
  ) {
    onChange(previous =>
      previous.map(section => (section.sectionKey === sectionKey ? updater(section) : section)),
    )
  }

  function moveFullWidthSection(index: number, direction: -1 | 1) {
    const target = index + direction
    if (target < 0 || target >= fullWidthSections.length) return
    const reordered = moveEntry(fullWidthSections, index, direction)
    onChange(() => [writingSection, ...reordered])
  }

  function addDynamicItem(sectionKey: 'writing' | 'gallery') {
    const section = sections.find(entry => entry.sectionKey === sectionKey)
    if (!section) return

    const existingIds = new Set(section.items.map(item => item.itemId))
    const pool = sectionKey === 'writing' ? availablePosts : availableGallery
    const chosenId = selectedAddIds[sectionKey] || pool.find(entry => !existingIds.has(entry.id))?.id
    if (!chosenId || existingIds.has(chosenId)) return

    const entry = pool.find(item => item.id === chosenId)
    if (!entry) return

    const newItem: AdminHomeItemSummary = {
      itemKind: expectedKindForSection(sectionKey),
      itemId: entry.id,
      label: entry.title,
      subtitle:
        sectionKey === 'writing' ? t.homeAdmin.publishedPostSubtitle : t.homeAdmin.publishedPhotoSubtitle,
      visible: true,
      available: true,
    }

    updateSection(sectionKey, current => ({
      ...current,
      items: [...current.items, newItem],
    }))
    setSelectedAddIds(previous => ({ ...previous, [sectionKey]: '' }))
  }

  function renderSectionCard(section: AdminHomeSectionState, fullWidthIndex?: number) {
    const isDynamic = section.sectionKey === 'writing' || section.sectionKey === 'gallery'
    const isProjects = section.sectionKey === 'projects'
    const isExperience = section.sectionKey === 'experience'
    const staticHandlers = isProjects
      ? projectHandlers
      : isExperience
        ? experienceHandlers
        : undefined
    const hasColumns = typeof fullWidthIndex === 'number'
    const existingIds = new Set(section.items.map(item => item.itemId))
    const availablePool =
      section.sectionKey === 'writing'
        ? availablePosts.filter(post => !existingIds.has(post.id))
        : section.sectionKey === 'gallery'
          ? availableGallery.filter(photo => !existingIds.has(photo.id))
          : []
    const currentAddId =
      section.sectionKey === 'writing' || section.sectionKey === 'gallery'
        ? (selectedAddIds[section.sectionKey] || availablePool[0]?.id || '')
        : ''

    // 按字段组合定制移动端与桌面端 12 列紧凑配比，避免单数字或短下拉独占整行
    const titleSpan =
      isDynamic && hasColumns
        ? 'col-span-12 md:col-span-4'
        : isDynamic
          ? 'col-span-12 sm:col-span-6'
          : 'col-span-12 sm:col-span-6 md:col-span-8'
    const maxItemsSpan =
      isDynamic && hasColumns
        ? 'col-span-6 md:col-span-2'
        : isDynamic
          ? 'col-span-4 sm:col-span-2'
          : 'col-span-6 sm:col-span-3 md:col-span-2'
    const maxColsSpan = isDynamic ? 'col-span-6 md:col-span-2' : 'col-span-6 sm:col-span-3 md:col-span-2'
    const modeSpan = hasColumns ? 'col-span-12 md:col-span-4' : 'col-span-8 sm:col-span-4'

    const emptyCopy = isDynamic
      ? t.homeAdmin.noManualEntries
      : isProjects
        ? t.siteSettings.noProjects
        : isExperience
          ? t.siteSettings.noExperience
          : t.homeAdmin.noSiteEntries

    return (
      <section
        key={section.sectionKey}
        aria-labelledby={`home-section-${section.sectionKey}`}
        className="space-y-4 rounded-2xl border p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h3 id={`home-section-${section.sectionKey}`} className="font-medium">
                {sectionTitles[section.sectionKey]}
              </h3>
              <div className="flex items-center gap-2">
                <Checkbox
                  id={`home-section-visible-${section.sectionKey}`}
                  checked={section.visible}
                  onCheckedChange={checked =>
                    updateSection(section.sectionKey, current => ({
                      ...current,
                      visible: checked === true,
                    }))
                  }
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

          {hasColumns && (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label={t.homeAdmin.moveSectionUp(section.sectionKey)}
                disabled={fullWidthIndex === 0}
                onClick={() => moveFullWidthSection(fullWidthIndex, -1)}
              >
                <ArrowUpIcon />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label={t.homeAdmin.moveSectionDown(section.sectionKey)}
                disabled={fullWidthIndex === fullWidthSections.length - 1}
                onClick={() => moveFullWidthSection(fullWidthIndex, 1)}
              >
                <ArrowDownIcon />
              </Button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-12 gap-3 sm:gap-4">
          <div className={`space-y-1.5 ${titleSpan}`}>
            <Label htmlFor={`home-title-${section.sectionKey}`}>{t.homeAdmin.headingLabel}</Label>
            <Input
              id={`home-title-${section.sectionKey}`}
              value={section.title}
              onChange={event =>
                updateSection(section.sectionKey, current => ({
                  ...current,
                  title: event.target.value,
                }))
              }
            />
          </div>

          <div className={`space-y-1.5 ${maxItemsSpan}`}>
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

          {hasColumns && (
            <div className={`space-y-1.5 ${maxColsSpan}`}>
              <Label htmlFor={`home-cols-${section.sectionKey}`}>{t.homeAdmin.maxColumnsLabel}</Label>
              <Select
                value={String(resolveSectionMaxColumns(section.sectionKey, section.maxColumns))}
                onValueChange={nextValue => {
                  const next = Number.parseInt(nextValue, 10) as BalancedGridMaxCols
                  updateSection(section.sectionKey, current => ({
                    ...current,
                    maxColumns: resolveSectionMaxColumns(section.sectionKey, next),
                  }))
                }}
              >
                <SelectTrigger id={`home-cols-${section.sectionKey}`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {HOME_DESKTOP_COLUMN_OPTIONS.map(option => (
                    <SelectItem key={option} value={String(option)}>
                      {t.homeAdmin.columnCountOption(option)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {isDynamic && (
            <div className={`space-y-1.5 ${modeSpan}`}>
              <Label htmlFor={`home-mode-${section.sectionKey}`}>{t.homeAdmin.selectionModeLabel}</Label>
              <Select
                value={section.sourceMode}
                onValueChange={nextValue =>
                  updateSection(section.sectionKey, current => ({
                    ...current,
                    sourceMode: nextValue as HomeSourceMode,
                  }))
                }
              >
                <SelectTrigger id={`home-mode-${section.sectionKey}`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="latest">{t.homeAdmin.modeLatest}</SelectItem>
                  <SelectItem value="manual">{t.homeAdmin.modeManual}</SelectItem>
                </SelectContent>
              </Select>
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
            {staticHandlers && (
              <Button type="button" size="sm" variant="outline" onClick={staticHandlers.onAdd}>
                <PlusIcon />
                {isProjects ? t.siteSettings.addProjectBtn : t.siteSettings.addExperienceBtn}
              </Button>
            )}
          </div>

          {section.items.length > 0 ? (
            <ul
              aria-label={t.homeAdmin.entriesListAria(section.sectionKey)}
              className="divide-y divide-border rounded-xl border"
            >
              {section.items.map((item, itemIndex) => (
                <li
                  key={item.itemId}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-medium">{item.label}</span>
                      {!isDynamic && (
                        <span className="shrink-0 font-mono text-xs text-muted-foreground">
                          {item.itemId}
                        </span>
                      )}
                      {!item.available && (
                        <span className="shrink-0 text-xs text-destructive">
                          {t.homeAdmin.unpublishedBadge}
                        </span>
                      )}
                    </div>
                    {item.subtitle && (
                      <p className="truncate text-xs text-muted-foreground">{item.subtitle}</p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1">
                    <div className="mr-1.5 flex items-center gap-1.5">
                      <Checkbox
                        id={`home-item-visible-${section.sectionKey}-${item.itemId}`}
                        checked={item.visible}
                        onCheckedChange={checked =>
                          updateSection(section.sectionKey, current => ({
                            ...current,
                            items: current.items.map(entry =>
                              entry.itemId === item.itemId
                                ? { ...entry, visible: checked === true }
                                : entry,
                            ),
                          }))
                        }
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
                      size="icon-sm"
                      aria-label={t.homeAdmin.moveEntryUp(item.label)}
                      disabled={itemIndex === 0}
                      onClick={() => {
                        const reordered = moveEntry(section.items, itemIndex, -1)
                        updateSection(section.sectionKey, current => ({
                          ...current,
                          items: moveEntry(current.items, itemIndex, -1),
                        }))
                        staticHandlers?.onReorder(reordered.map(entry => entry.itemId))
                      }}
                    >
                      <ArrowUpIcon />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t.homeAdmin.moveEntryDown(item.label)}
                      disabled={itemIndex === section.items.length - 1}
                      onClick={() => {
                        const reordered = moveEntry(section.items, itemIndex, 1)
                        updateSection(section.sectionKey, current => ({
                          ...current,
                          items: moveEntry(current.items, itemIndex, 1),
                        }))
                        staticHandlers?.onReorder(reordered.map(entry => entry.itemId))
                      }}
                    >
                      <ArrowDownIcon />
                    </Button>
                    {staticHandlers && (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={
                            isProjects
                              ? t.siteSettings.duplicateProject
                              : t.siteSettings.duplicateExperience
                          }
                          title={
                            isProjects
                              ? t.siteSettings.duplicateProject
                              : t.siteSettings.duplicateExperience
                          }
                          onClick={() => staticHandlers.onDuplicate(item.itemId)}
                        >
                          <CopyIcon />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => staticHandlers.onEdit(item.itemId)}
                        >
                          <PencilIcon />
                          {isProjects
                            ? t.siteSettings.editProjectBtn
                            : t.siteSettings.editExperienceBtn}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={
                            isProjects
                              ? t.siteSettings.removeProject
                              : t.siteSettings.removeExperience
                          }
                          title={
                            isProjects
                              ? t.siteSettings.removeProject
                              : t.siteSettings.removeExperience
                          }
                          onClick={() => staticHandlers.onDelete(item.itemId)}
                        >
                          <Trash2Icon />
                        </Button>
                      </>
                    )}
                    {isDynamic && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t.homeAdmin.removeEntry(item.label)}
                        onClick={() =>
                          updateSection(section.sectionKey, current => ({
                            ...current,
                            items: current.items.filter(entry => entry.itemId !== item.itemId),
                          }))
                        }
                      >
                        <Trash2Icon />
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{emptyCopy}</p>
          )}

          {isDynamic && (
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 pt-1">
              <Select
                value={currentAddId || undefined}
                disabled={availablePool.length === 0}
                onValueChange={nextValue =>
                  setSelectedAddIds(previous => ({
                    ...previous,
                    [section.sectionKey]: nextValue,
                  }))
                }
              >
                <SelectTrigger aria-label={t.homeAdmin.chooseEntryAria(section.sectionKey)} className="w-full">
                  <SelectValue placeholder={t.homeAdmin.noMorePublished} />
                </SelectTrigger>
                <SelectContent>
                  {availablePool.map(entry => (
                    <SelectItem key={entry.id} value={entry.id}>
                      {entry.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
    <div className="space-y-5">
      {renderSectionCard(writingSection)}
      {fullWidthSections.map((section, index) => renderSectionCard(section, index))}
    </div>
  )
}
