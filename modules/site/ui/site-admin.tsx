'use client'

import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowDownIcon, ArrowUpIcon, CopyIcon, DownloadIcon, Loader2Icon, PlusIcon, SaveIcon, Trash2Icon, UploadIcon } from 'lucide-react'
import { GitHubBrandIcon } from '@/components/icons/brand-icons'
import { MagneticButton } from '@/components/motion/magnetic-button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { LOCALE_META, SITE_LOCALE_PREFERENCES, SUPPORTED_LOCALES, useI18n, type LocalePreference } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { applyAccentToDocument, normalizeAccentTheme, readLocalAccentOverride } from '@/lib/theme-accent'
import { notifyFeedback, type FeedbackNotice } from '@/lib/toast-feedback'
import {
  nextCopyEntryId,
  serializeSiteConfigBundle,
  type ProjectEntry,
  type SiteConfig,
  type SiteEnvironmentStatus,
  type SocialLink,
  type WorkExperienceEntry,
} from '../site-model'
import { importSiteConfigAction, saveSiteConfigAction } from '../server/actions/site'
import { AccentPaletteControls } from './accent-palette-controls'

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

export function SiteAdmin({
  initial,
  environment,
}: {
  initial: SiteConfig
  environment: SiteEnvironmentStatus
}) {
  const router = useRouter()
  const { t } = useI18n()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [config, setConfig] = useState<SiteConfig>(initial)
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(initial))
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState(false)
  const [pendingImportSource, setPendingImportSource] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<FeedbackNotice | null>(null)
  const isDirty = JSON.stringify(config) !== savedSnapshot

  function reportFeedback(notice: FeedbackNotice, toastId = 'nimora-site-settings') {
    setFeedback(notice)
    notifyFeedback(notice, {
      id: toastId,
      signInLabel: t.authUi.signInTitle,
      onSignIn: () => router.push(routes.admin.login),
    })
  }

  function collectEntryIds(current: SiteConfig) {
    return new Set([
      ...current.projects.map(item => item.id),
      ...current.workExperience.map(item => item.id),
    ])
  }

  useEffect(() => {
    if (!isDirty) return
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isDirty])

  function updateConfig(updater: (current: SiteConfig) => SiteConfig) {
    setConfig(updater)
    setFeedback(null)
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
    notifyFeedback(
      { status: 'success', message: t.siteSettings.duplicatedSocialLinkFeedback },
      { id: 'nimora-site-settings-duplicate' },
    )
  }

  function addProject() {
    updateConfig(current => {
      const existing = collectEntryIds(current)
      const entry: ProjectEntry = {
        id: nextSlugId('project', existing),
        name: '',
        description: '',
        link: '',
        video: '',
      }
      return { ...current, projects: [...current.projects, entry] }
    })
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
    notifyFeedback(
      { status: 'success', message: t.siteSettings.duplicatedProjectFeedback(previewId) },
      { id: 'nimora-site-settings-duplicate' },
    )
  }

  function addExperience() {
    updateConfig(current => {
      const existing = collectEntryIds(current)
      const entry: WorkExperienceEntry = {
        id: nextSlugId('experience', existing),
        company: '',
        title: '',
        start: '',
        end: 'Present',
        link: '',
      }
      return { ...current, workExperience: [...current.workExperience, entry] }
    })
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
    notifyFeedback(
      { status: 'success', message: t.siteSettings.duplicatedExperienceFeedback(previewId) },
      { id: 'nimora-site-settings-duplicate' },
    )
  }

  async function handleSave() {
    if (saving || importing) return
    setSaving(true)
    setFeedback(null)
    try {
      const result = await saveSiteConfigAction(config)
      if (result.status === 'success') {
        setConfig(result.config)
        setSavedSnapshot(JSON.stringify(result.config))
        reportFeedback({ status: 'success', message: t.siteSettings.savedFeedback })
        if (readLocalAccentOverride() === null) {
          applyAccentToDocument(normalizeAccentTheme(result.config.site.accent))
        }
        router.refresh()
      } else {
        reportFeedback({
          status: 'error',
          message: result.message,
          signInRequired: 'signInRequired' in result ? result.signInRequired : undefined,
        })
      }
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
      setFeedback(null)
    } catch {
      reportFeedback({ status: 'error', message: t.siteSettings.importErrorFeedback })
    }
  }

  async function confirmImportJson() {
    if (!pendingImportSource || importing || saving) return
    const source = pendingImportSource
    setPendingImportSource(null)
    setImporting(true)
    setFeedback(null)
    try {
      const result = await importSiteConfigAction(source)
      if (result.status === 'success') {
        setConfig(result.config)
        setSavedSnapshot(JSON.stringify(result.config))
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
    <div className="space-y-8">
      <Card className="gap-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">{t.siteSettings.runtimeStatusHeading}</h2>
          <Badge variant="secondary" className="font-normal">
            {environment.deployMode} ({environment.providerLabel})
          </Badge>
        </div>
        <dl className="grid grid-cols-1 gap-3 text-muted-foreground sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs uppercase">{t.siteSettings.localDiskLabel}</dt>
            <dd className="text-foreground">{environment.hasPersistentDisk ? t.siteSettings.localDiskPersistent : t.siteSettings.localDiskEphemeral}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase">{t.siteSettings.databaseLabel}</dt>
            <dd className="text-foreground">{environment.databaseConfigured ? t.siteSettings.databaseConnected : t.siteSettings.databaseMissing}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase">{t.siteSettings.mediaStorageLabel}</dt>
            <dd className="text-foreground">
              {environment.mediaStorageConfigured ? t.siteSettings.mediaStorageReady : t.siteSettings.mediaStorageUnconfigured}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase">{t.siteSettings.adminOAuthLabel}</dt>
            <dd className="text-foreground">{environment.authConfigured ? t.siteSettings.adminOAuthConfigured : t.siteSettings.adminOAuthDisabled}</dd>
          </div>
        </dl>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-4 border-y py-4">
        <div className="flex flex-wrap items-center gap-2">
          <MagneticButton type="button" variant="outline" onClick={handleExportJson} disabled={saving || importing}>
            <DownloadIcon />
            {t.siteSettings.exportJson}
          </MagneticButton>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportJson}
            className="sr-only"
            aria-label={t.siteSettings.importJson}
          />
          <MagneticButton
            type="button"
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={saving || importing}
          >
            <UploadIcon />
            {importing ? t.siteSettings.importingJson : t.siteSettings.importJson}
          </MagneticButton>
        </div>

        <MagneticButton type="button" onClick={handleSave} disabled={saving || importing}>
          {saving ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
          {saving ? t.siteSettings.savingBtn : t.siteSettings.saveSettingsBtn}
        </MagneticButton>
      </div>

      {feedback && (
        <div
          role={feedback.status === 'error' ? 'alert' : 'status'}
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-muted/50 px-4 py-3 text-sm"
        >
          <span>{feedback.message}</span>
          {feedback.signInRequired && (
            <Button asChild size="sm" variant="outline">
              <Link href={routes.admin.login}>
                <GitHubBrandIcon aria-hidden="true" />
                {t.authUi.signInTitle}
              </Link>
            </Button>
          )}
        </div>
      )}

      <section className="space-y-4 rounded-2xl border p-5">
        <h2 className="font-medium">{t.siteSettings.metadataHeading}</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="site-default-locale">{t.siteSettings.defaultLocaleLabel}</Label>
            <Select
              value={config.site.defaultLocale ?? 'auto'}
              onValueChange={nextValue => {
                const value = nextValue as LocalePreference
                updateConfig(current => ({
                  ...current,
                  site: {
                    ...current.site,
                    defaultLocale: SITE_LOCALE_PREFERENCES.includes(value) ? value : 'auto',
                  },
                }))
              }}
            >
              <SelectTrigger id="site-default-locale" className="w-full max-w-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">
                  {t.nav.localeAuto}
                </SelectItem>
                {SUPPORTED_LOCALES.map(code => (
                  <SelectItem key={code} value={code}>
                    {LOCALE_META[code].nativeLabel}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground">{t.siteSettings.defaultLocaleHint}</p>
          </div>
          <div className="flex items-start gap-3 md:col-span-2 pt-1">
            <Switch
              id="site-editor-diff-gutter"
              checked={config.site.editorDiffGutter !== false}
              onCheckedChange={checked => {
                updateConfig(current => ({
                  ...current,
                  site: { ...current.site, editorDiffGutter: checked },
                }))
              }}
              className="mt-0.5"
            />
            <div className="space-y-1">
              <Label htmlFor="site-editor-diff-gutter" className="cursor-pointer font-medium">
                {t.siteSettings.editorDiffGutterLabel}
              </Label>
              <p className="text-sm text-muted-foreground">{t.siteSettings.editorDiffGutterHint}</p>
            </div>
          </div>
          <div className="space-y-3 border-t pt-4 md:col-span-2">
            <div className="space-y-1">
              <Label className="font-medium">{t.siteSettings.defaultAccentLabel}</Label>
              <p className="text-sm text-muted-foreground">{t.siteSettings.defaultAccentHint}</p>
            </div>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <AccentPaletteControls
                value={normalizeAccentTheme(config.site.accent)}
                onChange={nextAccent =>
                  updateConfig(current => ({
                    ...current,
                    site: { ...current.site, accent: nextAccent },
                  }))
                }
              />
              {(() => {
                const previewAccent = normalizeAccentTheme(config.site.accent)
                const previewStyle =
                  previewAccent.mode === 'hue'
                    ? ({ '--accent-hue': String(previewAccent.hue) } as CSSProperties)
                    : undefined
                return (
                  <div
                    data-accent={previewAccent.mode}
                    style={previewStyle}
                    className="flex shrink-0 items-center gap-3 rounded-xl border bg-background px-3.5 py-2.5"
                  >
                    <span className="inline-flex h-7 items-center rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground">
                      {t.siteSettings.defaultAccentPreviewBtn}
                    </span>
                    <span className="border-l-2 border-primary pl-2 text-xs font-medium text-foreground">
                      {t.siteSettings.defaultAccentPreviewActive}
                    </span>
                  </div>
                )
              })()}
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border p-5">
        <h2 className="font-medium">{t.siteSettings.profileHeading}</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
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
            <h2 className="font-medium">{t.siteSettings.projectsHeading}</h2>
            <p className="text-sm text-muted-foreground">
              {t.siteSettings.projectsDesc}
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={addProject}>
            <PlusIcon />
            {t.siteSettings.addProjectBtn}
          </Button>
        </div>

        {config.projects.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.siteSettings.noProjects}</p>
        ) : (
          <ul className="space-y-4">
            {config.projects.map((project, index) => (
              <li key={index} className="space-y-3 rounded-xl border p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{t.siteSettings.projectNumber(index + 1)}</span>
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
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor={`project-id-${index}`}>{t.siteSettings.fieldId}</Label>
                    <Input
                      id={`project-id-${index}`}
                      value={project.id}
                      onChange={event =>
                        updateConfig(current => ({
                          ...current,
                          projects: current.projects.map((item, idx) =>
                            idx === index ? { ...item, id: event.target.value } : item,
                          ),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`project-name-${index}`}>{t.siteSettings.fieldName}</Label>
                    <Input
                      id={`project-name-${index}`}
                      value={project.name}
                      onChange={event =>
                        updateConfig(current => ({
                          ...current,
                          projects: current.projects.map((item, idx) =>
                            idx === index ? { ...item, name: event.target.value } : item,
                          ),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`project-link-${index}`}>{t.siteSettings.fieldLink}</Label>
                    <Input
                      id={`project-link-${index}`}
                      value={project.link}
                      onChange={event =>
                        updateConfig(current => ({
                          ...current,
                          projects: current.projects.map((item, idx) =>
                            idx === index ? { ...item, link: event.target.value } : item,
                          ),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`project-video-${index}`}>{t.siteSettings.fieldPreviewVideo}</Label>
                    <Input
                      id={`project-video-${index}`}
                      value={project.video}
                      onChange={event =>
                        updateConfig(current => ({
                          ...current,
                          projects: current.projects.map((item, idx) =>
                            idx === index ? { ...item, video: event.target.value } : item,
                          ),
                        }))
                      }
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`project-desc-${index}`}>{t.siteSettings.fieldDescription}</Label>
                  <Input
                    id={`project-desc-${index}`}
                    value={project.description}
                    onChange={event =>
                      updateConfig(current => ({
                        ...current,
                        projects: current.projects.map((item, idx) =>
                          idx === index ? { ...item, description: event.target.value } : item,
                        ),
                      }))
                    }
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4 rounded-2xl border p-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-medium">{t.siteSettings.experienceHeading}</h2>
            <p className="text-sm text-muted-foreground">
              {t.siteSettings.experienceDesc}
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={addExperience}>
            <PlusIcon />
            {t.siteSettings.addExperienceBtn}
          </Button>
        </div>

        {config.workExperience.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.siteSettings.noExperience}</p>
        ) : (
          <ul className="space-y-4">
            {config.workExperience.map((job, index) => (
              <li key={index} className="space-y-3 rounded-xl border p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{t.siteSettings.experienceNumber(index + 1)}</span>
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
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor={`exp-id-${index}`}>{t.siteSettings.fieldId}</Label>
                    <Input
                      id={`exp-id-${index}`}
                      value={job.id}
                      onChange={event =>
                        updateConfig(current => ({
                          ...current,
                          workExperience: current.workExperience.map((item, idx) =>
                            idx === index ? { ...item, id: event.target.value } : item,
                          ),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`exp-company-${index}`}>{t.siteSettings.fieldCompany}</Label>
                    <Input
                      id={`exp-company-${index}`}
                      value={job.company}
                      onChange={event =>
                        updateConfig(current => ({
                          ...current,
                          workExperience: current.workExperience.map((item, idx) =>
                            idx === index ? { ...item, company: event.target.value } : item,
                          ),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`exp-title-${index}`}>{t.siteSettings.fieldTitle}</Label>
                    <Input
                      id={`exp-title-${index}`}
                      value={job.title}
                      onChange={event =>
                        updateConfig(current => ({
                          ...current,
                          workExperience: current.workExperience.map((item, idx) =>
                            idx === index ? { ...item, title: event.target.value } : item,
                          ),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`exp-start-${index}`}>{t.siteSettings.fieldStart}</Label>
                    <Input
                      id={`exp-start-${index}`}
                      value={job.start}
                      onChange={event =>
                        updateConfig(current => ({
                          ...current,
                          workExperience: current.workExperience.map((item, idx) =>
                            idx === index ? { ...item, start: event.target.value } : item,
                          ),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`exp-end-${index}`}>{t.siteSettings.fieldEnd}</Label>
                    <Input
                      id={`exp-end-${index}`}
                      value={job.end}
                      onChange={event =>
                        updateConfig(current => ({
                          ...current,
                          workExperience: current.workExperience.map((item, idx) =>
                            idx === index ? { ...item, end: event.target.value } : item,
                          ),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`exp-link-${index}`}>{t.siteSettings.fieldLink}</Label>
                    <Input
                      id={`exp-link-${index}`}
                      value={job.link}
                      onChange={event =>
                        updateConfig(current => ({
                          ...current,
                          workExperience: current.workExperience.map((item, idx) =>
                            idx === index ? { ...item, link: event.target.value } : item,
                          ),
                        }))
                      }
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-6">
        <p className="text-sm text-muted-foreground">
          {isDirty ? t.siteSettings.unsavedChangesHint : ''}
        </p>
        <MagneticButton type="button" onClick={handleSave} disabled={saving || importing}>
          {saving ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
          {saving ? t.siteSettings.savingBtn : t.siteSettings.saveSettingsBtn}
        </MagneticButton>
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
