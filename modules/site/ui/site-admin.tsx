'use client'

import { useRef, useState, type ChangeEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowDownIcon, ArrowUpIcon, CopyIcon, DownloadIcon, ExternalLinkIcon, Loader2Icon, PencilIcon, PlusIcon, SaveIcon, Trash2Icon, UploadIcon } from 'lucide-react'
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
        nextItems.push({
          itemKind: 'project',
          itemId: entry.id,
          label: entry.name || entry.id,
          subtitle: entry.description,
          visible: item.visible,
          available: true,
        })
      }
      for (const entry of config.projects) {
        if (seen.has(entry.id)) continue
        nextItems.push({
          itemKind: 'project',
          itemId: entry.id,
          label: entry.name || entry.id,
          subtitle: entry.description,
          visible: true,
          available: true,
        })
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
        nextItems.push({
          itemKind: 'experience',
          itemId: entry.id,
          label: [entry.title, entry.company].filter(Boolean).join(' · ') || entry.id,
          subtitle: `${entry.start} - ${entry.end}`.trim(),
          visible: item.visible,
          available: true,
        })
      }
      for (const entry of config.workExperience) {
        if (seen.has(entry.id)) continue
        nextItems.push({
          itemKind: 'experience',
          itemId: entry.id,
          label: [entry.title, entry.company].filter(Boolean).join(' · ') || entry.id,
          subtitle: `${entry.start} - ${entry.end}`.trim(),
          visible: true,
          available: true,
        })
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
  const [sections, setSections] = useState<AdminHomeSectionState[]>(initialHome.sections)
  const [savedSiteSnapshot, setSavedSiteSnapshot] = useState(() => JSON.stringify(initialSite))
  const [savedHomeSnapshot, setSavedHomeSnapshot] = useState(() => JSON.stringify(initialHome.sections))
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState(false)
  const [pendingImportSource, setPendingImportSource] = useState<string | null>(null)
  const [projectDialogState, setProjectDialogState] = useState<{
    mode: 'add' | 'edit'
    index?: number
    initial: ProjectEntry
  } | null>(null)
  const [experienceDialogState, setExperienceDialogState] = useState<{
    mode: 'add' | 'edit'
    index?: number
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

  function updateConfig(updater: (current: SiteConfig) => SiteConfig) {
    const next = updater(config)
    setConfig(next)
    if (next.projects !== config.projects || next.workExperience !== config.workExperience) {
      setSections(previous => syncStaticSectionItems(previous, next))
    }
  }

  function addSocialLink() {
    const empty: SocialLink = { label: '', link: '' }
    updateConfig(current => ({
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
    updateConfig(current => {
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

  function openEditProjectDialog(index: number) {
    const target = config.projects[index]
    if (!target) return
    setProjectDialogState({
      mode: 'edit',
      index,
      initial: { ...target },
    })
  }

  function applyProjectDialog(entry: ProjectEntry) {
    if (!projectDialogState) return
    if (projectDialogState.mode === 'add') {
      updateConfig(current => ({ ...current, projects: [...current.projects, entry] }))
    } else if (typeof projectDialogState.index === 'number') {
      const targetIndex = projectDialogState.index
      updateConfig(current => ({
        ...current,
        projects: current.projects.map((item, idx) => (idx === targetIndex ? entry : item)),
      }))
    }
    setProjectDialogState(null)
  }

  function duplicateProject(index: number) {
    const source = config.projects[index]
    if (!source) return
    const previewId = nextCopyEntryId(source.id, 'project', collectEntryIds(config))
    updateConfig(current => {
      const target = current.projects[index]
      if (!target) return current
      const existing = collectEntryIds(current)
      const id = existing.has(previewId)
        ? nextCopyEntryId(target.id, 'project', existing)
        : previewId
      const next = [...current.projects]
      next.splice(index + 1, 0, { ...target, id })
      return { ...current, projects: next }
    })
    reportFeedback({ status: 'success', message: t.siteSettings.duplicatedProjectFeedback(previewId) })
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

  function openEditExperienceDialog(index: number) {
    const target = config.workExperience[index]
    if (!target) return
    setExperienceDialogState({
      mode: 'edit',
      index,
      initial: { ...target },
    })
  }

  function applyExperienceDialog(entry: WorkExperienceEntry) {
    if (!experienceDialogState) return
    if (experienceDialogState.mode === 'add') {
      updateConfig(current => ({
        ...current,
        workExperience: [...current.workExperience, entry],
      }))
    } else if (typeof experienceDialogState.index === 'number') {
      const targetIndex = experienceDialogState.index
      updateConfig(current => ({
        ...current,
        workExperience: current.workExperience.map((item, idx) => (idx === targetIndex ? entry : item)),
      }))
    }
    setExperienceDialogState(null)
  }

  function duplicateExperience(index: number) {
    const source = config.workExperience[index]
    if (!source) return
    const previewId = nextCopyEntryId(source.id, 'experience', collectEntryIds(config))
    updateConfig(current => {
      const target = current.workExperience[index]
      if (!target) return current
      const existing = collectEntryIds(current)
      const id = existing.has(previewId)
        ? nextCopyEntryId(target.id, 'experience', existing)
        : previewId
      const next = [...current.workExperience]
      next.splice(index + 1, 0, { ...target, id })
      return { ...current, workExperience: next }
    })
    reportFeedback({ status: 'success', message: t.siteSettings.duplicatedExperienceFeedback(previewId) })
  }

  async function handleSave() {
    if (saving || importing) return
    setSaving(true)
    try {
      const shouldSaveSite = isSiteDirty || !isHomeDirty
      let latestConfig = config
      if (shouldSaveSite) {
        const siteResult = await saveSiteConfigAction(config)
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
      const shouldSaveHome = isHomeDirty || JSON.stringify(syncedSections) !== savedHomeSnapshot || !isSiteDirty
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
                updateConfig(current => ({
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
                updateConfig(current => ({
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
                updateConfig(current => ({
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
                updateConfig(current => ({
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
                updateConfig(current => ({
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
              updateConfig(current => ({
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
                      updateConfig(current => ({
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
                      updateConfig(current => ({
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
                        updateConfig(current => ({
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
                        updateConfig(current => ({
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
                        updateConfig(current => ({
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

      <section className="space-y-4 rounded-2xl border p-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-medium">{t.siteSettings.projectsHeading}</h3>
            <p className="text-sm text-muted-foreground">
              {t.siteSettings.projectsDesc}
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={openAddProjectDialog}>
            <PlusIcon />
            {t.siteSettings.addProjectBtn}
          </Button>
        </div>

        {config.projects.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.siteSettings.noProjects}</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {config.projects.map((project, index) => (
              <li key={project.id || index} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{project.name || project.id || t.siteSettings.projectNumber(index + 1)}</span>
                    <span className="text-xs text-muted-foreground">{project.id}</span>
                  </div>
                  {(project.description || project.link) && (
                    <p className="truncate text-xs text-muted-foreground">
                      {[project.description, project.link].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t.siteSettings.moveProjectUp}
                    title={t.siteSettings.moveProjectUp}
                    disabled={index === 0}
                    onClick={() =>
                      updateConfig(current => ({
                        ...current,
                        projects: moveItem(current.projects, index, -1),
                      }))
                    }
                  >
                    <ArrowUpIcon />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t.siteSettings.moveProjectDown}
                    title={t.siteSettings.moveProjectDown}
                    disabled={index === config.projects.length - 1}
                    onClick={() =>
                      updateConfig(current => ({
                        ...current,
                        projects: moveItem(current.projects, index, 1),
                      }))
                    }
                  >
                    <ArrowDownIcon />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t.siteSettings.duplicateProject}
                    title={t.siteSettings.duplicateProject}
                    onClick={() => duplicateProject(index)}
                  >
                    <CopyIcon />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => openEditProjectDialog(index)}
                  >
                    <PencilIcon />
                    {t.siteSettings.editProjectBtn}
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t.siteSettings.removeProject}
                    title={t.siteSettings.removeProject}
                    onClick={() =>
                      updateConfig(current => ({
                        ...current,
                        projects: current.projects.filter((_, idx) => idx !== index),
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
      </section>

      <section className="space-y-4 rounded-2xl border p-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-medium">{t.siteSettings.experienceHeading}</h3>
            <p className="text-sm text-muted-foreground">
              {t.siteSettings.experienceDesc}
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={openAddExperienceDialog}>
            <PlusIcon />
            {t.siteSettings.addExperienceBtn}
          </Button>
        </div>

        {config.workExperience.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.siteSettings.noExperience}</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {config.workExperience.map((job, index) => (
              <li key={job.id || index} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">
                      {[job.company, job.title].filter(Boolean).join(' · ') || job.id || t.siteSettings.experienceNumber(index + 1)}
                    </span>
                    <span className="text-xs text-muted-foreground">{job.id}</span>
                  </div>
                  {(job.start || job.end || job.link) && (
                    <p className="truncate text-xs text-muted-foreground">
                      {[`${job.start}${job.end ? ` – ${job.end}` : ''}`.trim(), job.link].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t.siteSettings.moveExperienceUp}
                    title={t.siteSettings.moveExperienceUp}
                    disabled={index === 0}
                    onClick={() =>
                      updateConfig(current => ({
                        ...current,
                        workExperience: moveItem(current.workExperience, index, -1),
                      }))
                    }
                  >
                    <ArrowUpIcon />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t.siteSettings.moveExperienceDown}
                    title={t.siteSettings.moveExperienceDown}
                    disabled={index === config.workExperience.length - 1}
                    onClick={() =>
                      updateConfig(current => ({
                        ...current,
                        workExperience: moveItem(current.workExperience, index, 1),
                      }))
                    }
                  >
                    <ArrowDownIcon />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t.siteSettings.duplicateExperience}
                    title={t.siteSettings.duplicateExperience}
                    onClick={() => duplicateExperience(index)}
                  >
                    <CopyIcon />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => openEditExperienceDialog(index)}
                  >
                    <PencilIcon />
                    {t.siteSettings.editExperienceBtn}
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t.siteSettings.removeExperience}
                    title={t.siteSettings.removeExperience}
                    onClick={() =>
                      updateConfig(current => ({
                        ...current,
                        workExperience: current.workExperience.filter((_, idx) => idx !== index),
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
        />
      </div>

      {projectDialogState && (
        <ProjectEntryDialog
          key={`${projectDialogState.mode}-${projectDialogState.index ?? 'new'}-${projectDialogState.initial.id}`}
          open
          mode={projectDialogState.mode}
          initial={projectDialogState.initial}
          onClose={() => setProjectDialogState(null)}
          onApply={applyProjectDialog}
        />
      )}

      {experienceDialogState && (
        <ExperienceEntryDialog
          key={`${experienceDialogState.mode}-${experienceDialogState.index ?? 'new'}-${experienceDialogState.initial.id}`}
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
