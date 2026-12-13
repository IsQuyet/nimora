'use client'

import { useRef, useState, type ChangeEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  Loader2Icon,
  PlusIcon,
  SaveIcon,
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useActionFeedback } from '@/hooks/useActionFeedback'
import { useBeforeUnload } from '@/hooks/useBeforeUnload'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import {
  resolveSectionMaxColumns,
  type AdminHomeData,
  type AdminHomeItemSummary,
  type AdminHomeSectionState,
} from '../home-model'
import {
  nextCopyEntryId,
  serializeSiteConfigBundle,
  type ProjectEntry,
  type SiteConfig,
  type SocialLink,
  type WorkExperienceEntry,
} from '../site-model'
import { saveHomeConfigAction } from '../server/actions/home'
import { importSiteConfigAction, saveSiteConfigAction } from '../server/actions/site'
import { HomeCurationSections } from './home-admin'
import { ExperienceEntryDialog, ProjectEntryDialog } from './site-entry-dialogs'

function moveItem<T>(list: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction
  if (target < 0 || target >= list.length) return list
  const next = [...list]
  const [entry] = next.splice(index, 1)
  next.splice(target, 0, entry)
  return next
}

function nextSlugId(prefix: string, existingIds: ReadonlySet<string>) {
  let index = existingIds.size + 1
  while (existingIds.has(`${prefix}-${index}`)) index += 1
  return `${prefix}-${index}`
}

function toProjectSummary(entry: ProjectEntry, visible: boolean): AdminHomeItemSummary {
  return {
    itemKind: 'project',
    itemId: entry.id,
    label: entry.name || entry.id,
    subtitle: [entry.description, entry.link].filter(Boolean).join(' · '),
    visible,
    available: true,
  }
}

function toExperienceSummary(entry: WorkExperienceEntry, visible: boolean): AdminHomeItemSummary {
  const dateRange = `${entry.start}${entry.end ? ` – ${entry.end}` : ''}`.trim()
  return {
    itemKind: 'experience',
    itemId: entry.id,
    label: [entry.title, entry.company].filter(Boolean).join(' · ') || entry.id,
    subtitle: [dateRange, entry.link].filter(Boolean).join(' · '),
    visible,
    available: true,
  }
}

function reorderEntriesByIds<T extends { id: string }>(entries: T[], orderedIds: string[]): T[] {
  const byId = new Map(entries.map(entry => [entry.id, entry]))
  const ordered: T[] = []
  const seen = new Set<string>()
  for (const id of orderedIds) {
    const entry = byId.get(id)
    if (!entry || seen.has(id)) continue
    seen.add(id)
    ordered.push(entry)
  }
  for (const entry of entries) {
    if (!seen.has(entry.id)) ordered.push(entry)
  }
  return ordered
}

function syncStaticSectionItems(
  sections: AdminHomeSectionState[],
  config: SiteConfig,
): AdminHomeSectionState[] {
  return sections.map(section => {
    if (section.sectionKey === 'projects') {
      const byId = new Map(config.projects.map(entry => [entry.id, entry]))
      const seen = new Set<string>()
      const nextItems: AdminHomeItemSummary[] = []
      for (const item of section.items) {
        const entry = byId.get(item.itemId)
        if (!entry || seen.has(entry.id)) continue
        seen.add(entry.id)
        nextItems.push(toProjectSummary(entry, item.visible))
      }
      for (const entry of config.projects) {
        if (seen.has(entry.id)) continue
        nextItems.push(toProjectSummary(entry, true))
      }
      return { ...section, items: nextItems }
    }

    if (section.sectionKey === 'experience') {
      const byId = new Map(config.workExperience.map(entry => [entry.id, entry]))
      const seen = new Set<string>()
      const nextItems: AdminHomeItemSummary[] = []
      for (const item of section.items) {
        const entry = byId.get(item.itemId)
        if (!entry || seen.has(entry.id)) continue
        seen.add(entry.id)
        nextItems.push(toExperienceSummary(entry, item.visible))
      }
      for (const entry of config.workExperience) {
        if (seen.has(entry.id)) continue
        nextItems.push(toExperienceSummary(entry, true))
      }
      return { ...section, items: nextItems }
    }

    return section
  })
}

export function SiteAdmin({
  initialSite,
  initialHome,
}: {
  initialSite: SiteConfig
  initialHome: AdminHomeData
}) {
  const router = useRouter()
  const { t } = useI18n()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [config, setConfig] = useState<SiteConfig>(initialSite)
  const [sections, setSections] = useState<AdminHomeSectionState[]>(() =>
    syncStaticSectionItems(initialHome.sections, initialSite),
  )
  const [savedSiteSnapshot, setSavedSiteSnapshot] = useState(() => JSON.stringify(initialSite))
  const [savedHomeSnapshot, setSavedHomeSnapshot] = useState(() =>
    JSON.stringify(syncStaticSectionItems(initialHome.sections, initialSite)),
  )
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState(false)
  const [pendingImportSource, setPendingImportSource] = useState<string | null>(null)
  const [projectDialogState, setProjectDialogState] = useState<{
    mode: 'add' | 'edit'
    originalId?: string
    initial: ProjectEntry
  } | null>(null)
  const [experienceDialogState, setExperienceDialogState] = useState<{
    mode: 'add' | 'edit'
    originalId?: string
    initial: WorkExperienceEntry
  } | null>(null)
  const { notify: reportFeedback } = useActionFeedback()
  const isSiteDirty = JSON.stringify(config) !== savedSiteSnapshot
  const isHomeDirty = JSON.stringify(sections) !== savedHomeSnapshot
  const isDirty = isSiteDirty || isHomeDirty

  useBeforeUnload(isDirty)

  function collectEntryIds(current: SiteConfig) {
    return new Set([
      ...current.projects.map(item => item.id),
      ...current.workExperience.map(item => item.id),
    ])
  }

  function addSocialLink() {
    const empty: SocialLink = { label: '', link: '' }
    setConfig(current => ({
      ...current,
      profile: {
        ...current.profile,
        socialLinks: [...current.profile.socialLinks, empty],
      },
    }))
  }

  function duplicateSocialLink(index: number) {
    const source = config.profile.socialLinks[index]
    if (!source) return
    setConfig(current => {
      const target = current.profile.socialLinks[index]
      if (!target) return current
      const next = [...current.profile.socialLinks]
      next.splice(index + 1, 0, { ...target })
      return {
        ...current,
        profile: {
          ...current.profile,
          socialLinks: next,
        },
      }
    })
    reportFeedback({ status: 'success', message: t.siteSettings.duplicatedSocialLinkFeedback })
  }

  function openAddProjectDialog() {
    const existing = collectEntryIds(config)
    setProjectDialogState({
      mode: 'add',
      initial: {
        id: nextSlugId('project', existing),
        name: '',
        description: '',
        link: '',
        video: '',
      },
    })
  }

  function openEditProjectDialog(itemId: string) {
    const target = config.projects.find(item => item.id === itemId)
    if (!target) return
    setProjectDialogState({
      mode: 'edit',
      originalId: target.id,
      initial: { ...target },
    })
  }

  function applyProjectDialog(entry: ProjectEntry) {
    if (!projectDialogState) return
    if (projectDialogState.mode === 'add') {
      setConfig(current => ({ ...current, projects: [...current.projects, entry] }))
      setSections(previous =>
        previous.map(section =>
          section.sectionKey === 'projects'
            ? { ...section, items: [...section.items, toProjectSummary(entry, true)] }
            : section,
        ),
      )
    } else if (projectDialogState.originalId) {
      const originalId = projectDialogState.originalId
      setConfig(current => ({
        ...current,
        projects: current.projects.map(item => (item.id === originalId ? entry : item)),
      }))
      setSections(previous =>
        previous.map(section =>
          section.sectionKey === 'projects'
            ? {
                ...section,
                items: section.items.map(item =>
                  item.itemId === originalId ? toProjectSummary(entry, item.visible) : item,
                ),
              }
            : section,
        ),
      )
    }
    setProjectDialogState(null)
  }

  function duplicateProject(itemId: string) {
    const sourceIndex = config.projects.findIndex(item => item.id === itemId)
    if (sourceIndex < 0) return
    const source = config.projects[sourceIndex]
    const copyId = nextCopyEntryId(source.id, 'project', collectEntryIds(config))
    const copy: ProjectEntry = { ...source, id: copyId }

    setConfig(current => {
      const idx = current.projects.findIndex(item => item.id === itemId)
      if (idx < 0) return current
      const next = [...current.projects]
      next.splice(idx + 1, 0, copy)
      return { ...current, projects: next }
    })
    setSections(previous =>
      previous.map(section => {
        if (section.sectionKey !== 'projects') return section
        const idx = section.items.findIndex(item => item.itemId === itemId)
        if (idx < 0) return { ...section, items: [...section.items, toProjectSummary(copy, true)] }
        const nextItems = [...section.items]
        nextItems.splice(idx + 1, 0, toProjectSummary(copy, section.items[idx].visible))
        return { ...section, items: nextItems }
      }),
    )
    reportFeedback({ status: 'success', message: t.siteSettings.duplicatedProjectFeedback(copyId) })
  }

  function deleteProject(itemId: string) {
    setConfig(current => ({
      ...current,
      projects: current.projects.filter(item => item.id !== itemId),
    }))
    setSections(previous =>
      previous.map(section =>
        section.sectionKey === 'projects'
          ? { ...section, items: section.items.filter(item => item.itemId !== itemId) }
          : section,
      ),
    )
  }

  function reorderProjects(nextIds: string[]) {
    setConfig(current => ({
      ...current,
      projects: reorderEntriesByIds(current.projects, nextIds),
    }))
  }

  function openAddExperienceDialog() {
    const existing = collectEntryIds(config)
    setExperienceDialogState({
      mode: 'add',
      initial: {
        id: nextSlugId('experience', existing),
        company: '',
        title: '',
        start: '',
        end: 'Present',
        link: '',
      },
    })
  }

  function openEditExperienceDialog(itemId: string) {
    const target = config.workExperience.find(item => item.id === itemId)
    if (!target) return
    setExperienceDialogState({
      mode: 'edit',
      originalId: target.id,
      initial: { ...target },
    })
  }

  function applyExperienceDialog(entry: WorkExperienceEntry) {
    if (!experienceDialogState) return
    if (experienceDialogState.mode === 'add') {
      setConfig(current => ({
        ...current,
        workExperience: [...current.workExperience, entry],
      }))
      setSections(previous =>
        previous.map(section =>
          section.sectionKey === 'experience'
            ? { ...section, items: [...section.items, toExperienceSummary(entry, true)] }
            : section,
        ),
      )
    } else if (experienceDialogState.originalId) {
      const originalId = experienceDialogState.originalId
      setConfig(current => ({
        ...current,
        workExperience: current.workExperience.map(item => (item.id === originalId ? entry : item)),
      }))
      setSections(previous =>
        previous.map(section =>
          section.sectionKey === 'experience'
            ? {
                ...section,
                items: section.items.map(item =>
                  item.itemId === originalId ? toExperienceSummary(entry, item.visible) : item,
                ),
              }
            : section,
        ),
      )
    }
    setExperienceDialogState(null)
  }

  function duplicateExperience(itemId: string) {
    const sourceIndex = config.workExperience.findIndex(item => item.id === itemId)
    if (sourceIndex < 0) return
    const source = config.workExperience[sourceIndex]
    const copyId = nextCopyEntryId(source.id, 'experience', collectEntryIds(config))
    const copy: WorkExperienceEntry = { ...source, id: copyId }

    setConfig(current => {
      const idx = current.workExperience.findIndex(item => item.id === itemId)
      if (idx < 0) return current
      const next = [...current.workExperience]
      next.splice(idx + 1, 0, copy)
      return { ...current, workExperience: next }
    })
    setSections(previous =>
      previous.map(section => {
        if (section.sectionKey !== 'experience') return section
        const idx = section.items.findIndex(item => item.itemId === itemId)
        if (idx < 0) {
          return { ...section, items: [...section.items, toExperienceSummary(copy, true)] }
        }
        const nextItems = [...section.items]
        nextItems.splice(idx + 1, 0, toExperienceSummary(copy, section.items[idx].visible))
        return { ...section, items: nextItems }
      }),
    )
    reportFeedback({ status: 'success', message: t.siteSettings.duplicatedExperienceFeedback(copyId) })
  }

  function deleteExperience(itemId: string) {
    setConfig(current => ({
      ...current,
      workExperience: current.workExperience.filter(item => item.id !== itemId),
    }))
    setSections(previous =>
      previous.map(section =>
        section.sectionKey === 'experience'
          ? { ...section, items: section.items.filter(item => item.itemId !== itemId) }
          : section,
      ),
    )
  }

  function reorderExperience(nextIds: string[]) {
    setConfig(current => ({
      ...current,
      workExperience: reorderEntriesByIds(current.workExperience, nextIds),
    }))
  }

  async function handleSave() {
    if (saving || importing) return
    setSaving(true)
    try {
      const projectSection = sections.find(section => section.sectionKey === 'projects')
      const experienceSection = sections.find(section => section.sectionKey === 'experience')
      const orderedConfig: SiteConfig = {
        ...config,
        projects: projectSection
          ? reorderEntriesByIds(config.projects, projectSection.items.map(item => item.itemId))
          : config.projects,
        workExperience: experienceSection
          ? reorderEntriesByIds(config.workExperience, experienceSection.items.map(item => item.itemId))
          : config.workExperience,
      }

      const shouldSaveSite = JSON.stringify(orderedConfig) !== savedSiteSnapshot || !isHomeDirty
      let latestConfig = orderedConfig
      if (shouldSaveSite) {
        const siteResult = await saveSiteConfigAction(orderedConfig)
        if (siteResult.status !== 'success') {
          reportFeedback({
            status: 'error',
            message: siteResult.message,
            signInRequired: 'signInRequired' in siteResult ? siteResult.signInRequired : undefined,
          })
          return
        }
        latestConfig = siteResult.config
        setConfig(latestConfig)
        setSavedSiteSnapshot(JSON.stringify(latestConfig))
      }

      const syncedSections = syncStaticSectionItems(sections, latestConfig)
      const shouldSaveHome =
        isHomeDirty || JSON.stringify(syncedSections) !== savedHomeSnapshot || !isSiteDirty
      if (shouldSaveHome) {
        const writingSection = syncedSections.find(section => section.sectionKey === 'writing')!
        const fullWidthSections = syncedSections.filter(section => section.sectionKey !== 'writing')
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
        const homeResult = await saveHomeConfigAction({ sections: normalized })
        if (homeResult.status !== 'success') {
          reportFeedback({
            status: 'error',
            message: homeResult.message,
            signInRequired: 'signInRequired' in homeResult ? homeResult.signInRequired : undefined,
          })
          return
        }
        setSections(syncedSections)
        setSavedHomeSnapshot(JSON.stringify(syncedSections))
      }

      reportFeedback({ status: 'success', message: t.siteSettings.savedFeedback })
      router.refresh()
    } catch {
      reportFeedback({ status: 'error', message: t.siteSettings.saveErrorFeedback })
    } finally {
      setSaving(false)
    }
  }

  function handleExportJson() {
    try {
      const serialized = serializeSiteConfigBundle(config)
      const blob = new Blob([serialized], { type: 'application/json;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'site.json'
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch {
      reportFeedback({ status: 'error', message: t.siteSettings.exportInvalidFeedback })
    }
  }

  async function handleImportJson(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || importing || saving) return

    try {
      const source = await file.text()
      setPendingImportSource(source)
    } catch {
      reportFeedback({ status: 'error', message: t.siteSettings.importErrorFeedback })
    }
  }

  async function confirmImportJson() {
    if (!pendingImportSource || importing || saving) return
    const source = pendingImportSource
    setPendingImportSource(null)
    setImporting(true)
    try {
      const result = await importSiteConfigAction(source)
      if (result.status === 'success') {
        setConfig(result.config)
        setSavedSiteSnapshot(JSON.stringify(result.config))
        setSections(previous => syncStaticSectionItems(previous, result.config))
        reportFeedback({ status: 'success', message: t.siteSettings.importedFeedback })
        router.refresh()
      } else {
        reportFeedback({
          status: 'error',
          message: result.message,
          signInRequired: 'signInRequired' in result ? result.signInRequired : undefined,
        })
      }
    } catch {
      reportFeedback({ status: 'error', message: t.siteSettings.importErrorFeedback })
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="space-y-10">
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-medium">{t.siteSettings.catalogSectionHeading}</h2>
            <p className="text-sm text-muted-foreground">{t.siteSettings.catalogSectionDesc}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={handleExportJson} disabled={saving || importing}>
              <DownloadIcon />
              {t.siteSettings.exportJson}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportJson}
              className="sr-only"
              aria-label={t.siteSettings.importJson}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={saving || importing}
            >
              <UploadIcon />
              {importing ? t.siteSettings.importingJson : t.siteSettings.importJson}
            </Button>
          </div>
        </div>

        <section className="space-y-4 rounded-2xl border p-5">
          <h3 className="font-medium">{t.siteSettings.metadataHeading}</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="site-name">{t.siteSettings.siteNameLabel}</Label>
              <Input
                id="site-name"
                value={config.site.name}
                onChange={event =>
                  setConfig(current => ({
                    ...current,
                    site: { ...current.site, name: event.target.value },
                  }))
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="site-description">{t.siteSettings.siteDescriptionLabel}</Label>
              <Input
                id="site-description"
                value={config.site.description}
                onChange={event =>
                  setConfig(current => ({
                    ...current,
                    site: { ...current.site, description: event.target.value },
                  }))
                }
              />
            </div>
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border p-5">
          <h3 className="font-medium">{t.siteSettings.profileHeading}</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="profile-name">{t.siteSettings.displayNameLabel}</Label>
              <Input
                id="profile-name"
                value={config.profile.name}
                onChange={event =>
                  setConfig(current => ({
                    ...current,
                    profile: { ...current.profile, name: event.target.value },
                  }))
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="profile-role">{t.siteSettings.roleLabel}</Label>
              <Input
                id="profile-role"
                value={config.profile.role}
                onChange={event =>
                  setConfig(current => ({
                    ...current,
                    profile: { ...current.profile, role: event.target.value },
                  }))
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="profile-email">{t.siteSettings.emailLabel}</Label>
              <Input
                id="profile-email"
                type="email"
                value={config.profile.email}
                onChange={event =>
                  setConfig(current => ({
                    ...current,
                    profile: { ...current.profile, email: event.target.value },
                  }))
                }
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="profile-description">{t.siteSettings.introductionLabel}</Label>
            <Textarea
              id="profile-description"
              rows={3}
              value={config.profile.description}
              onChange={event =>
                setConfig(current => ({
                  ...current,
                  profile: { ...current.profile, description: event.target.value },
                }))
              }
            />
          </div>

          <div className="space-y-3 border-t pt-4">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-sm font-medium">{t.siteSettings.socialLinksHeading}</h3>
              <Button type="button" size="sm" variant="outline" onClick={addSocialLink}>
                <PlusIcon />
                {t.siteSettings.addLinkBtn}
              </Button>
            </div>
            {config.profile.socialLinks.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t.siteSettings.noSocialLinks}</p>
            ) : (
              <ul className="space-y-2">
                {config.profile.socialLinks.map((social, index) => (
                  <li key={index} className="grid grid-cols-1 gap-2 rounded-xl border p-3 sm:grid-cols-[1fr_2fr_auto]">
                    <Input
                      aria-label={t.siteSettings.socialLabelAria(index + 1)}
                      placeholder="GitHub"
                      value={social.label}
                      onChange={event =>
                        setConfig(current => ({
                          ...current,
                          profile: {
                            ...current.profile,
                            socialLinks: current.profile.socialLinks.map((item, idx) =>
                              idx === index ? { ...item, label: event.target.value } : item,
                            ),
                          },
                        }))
                      }
                    />
                    <Input
                      aria-label={t.siteSettings.socialUrlAria(index + 1)}
                      placeholder="https://github.com/..."
                      value={social.link}
                      onChange={event =>
                        setConfig(current => ({
                          ...current,
                          profile: {
                            ...current.profile,
                            socialLinks: current.profile.socialLinks.map((item, idx) =>
                              idx === index ? { ...item, link: event.target.value } : item,
                            ),
                          },
                        }))
                      }
                    />
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={t.siteSettings.moveSocialUp}
                        title={t.siteSettings.moveSocialUp}
                        disabled={index === 0}
                        onClick={() =>
                          setConfig(current => ({
                            ...current,
                            profile: {
                              ...current.profile,
                              socialLinks: moveItem(current.profile.socialLinks, index, -1),
                            },
                          }))
                        }
                      >
                        <ArrowUpIcon />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={t.siteSettings.moveSocialDown}
                        title={t.siteSettings.moveSocialDown}
                        disabled={index === config.profile.socialLinks.length - 1}
                        onClick={() =>
                          setConfig(current => ({
                            ...current,
                            profile: {
                              ...current.profile,
                              socialLinks: moveItem(current.profile.socialLinks, index, 1),
                            },
                          }))
                        }
                      >
                        <ArrowDownIcon />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={t.siteSettings.duplicateSocialLink}
                        title={t.siteSettings.duplicateSocialLink}
                        onClick={() => duplicateSocialLink(index)}
                      >
                        <CopyIcon />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={t.siteSettings.removeSocialLink}
                        title={t.siteSettings.removeSocialLink}
                        onClick={() =>
                          setConfig(current => ({
                            ...current,
                            profile: {
                              ...current.profile,
                              socialLinks: current.profile.socialLinks.filter((_, idx) => idx !== index),
                            },
                          }))
                        }
                      >
                        <Trash2Icon />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <div className="space-y-5 border-t pt-8">
        <div className="space-y-1">
          <h2 className="text-lg font-medium">{t.siteSettings.homepageSectionHeading}</h2>
          <p className="text-sm text-muted-foreground">{t.siteSettings.homepageSectionDesc}</p>
        </div>

        <HomeCurationSections
          sections={sections}
          availablePosts={initialHome.availablePosts}
          availableGallery={initialHome.availableGallery}
          onChange={setSections}
          projectHandlers={{
            onAdd: openAddProjectDialog,
            onEdit: openEditProjectDialog,
            onDuplicate: duplicateProject,
            onDelete: deleteProject,
            onReorder: reorderProjects,
          }}
          experienceHandlers={{
            onAdd: openAddExperienceDialog,
            onEdit: openEditExperienceDialog,
            onDuplicate: duplicateExperience,
            onDelete: deleteExperience,
            onReorder: reorderExperience,
          }}
        />
      </div>

      {projectDialogState && (
        <ProjectEntryDialog
          key={`${projectDialogState.mode}-${projectDialogState.originalId ?? 'new'}-${projectDialogState.initial.id}`}
          open
          mode={projectDialogState.mode}
          initial={projectDialogState.initial}
          onClose={() => setProjectDialogState(null)}
          onApply={applyProjectDialog}
        />
      )}

      {experienceDialogState && (
        <ExperienceEntryDialog
          key={`${experienceDialogState.mode}-${experienceDialogState.originalId ?? 'new'}-${experienceDialogState.initial.id}`}
          open
          mode={experienceDialogState.mode}
          initial={experienceDialogState.initial}
          onClose={() => setExperienceDialogState(null)}
          onApply={applyExperienceDialog}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-6">
        <p className="text-sm text-muted-foreground">
          {isDirty ? t.siteSettings.unsavedChangesHint : ''}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild variant="outline">
            <Link href={routes.home}>
              <ExternalLinkIcon />
              {t.homeAdmin.viewHomepage}
            </Link>
          </Button>
          <Button type="button" onClick={handleSave} disabled={saving || importing}>
            {saving ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
            {saving ? t.siteSettings.savingBtn : t.siteSettings.saveSettingsBtn}
          </Button>
        </div>
      </div>

      <AlertDialog
        open={Boolean(pendingImportSource)}
        onOpenChange={open => { if (!open) setPendingImportSource(null) }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.siteSettings.importConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.siteSettings.importConfirmDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmImportJson()}>
              {t.siteSettings.importConfirmAction}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
