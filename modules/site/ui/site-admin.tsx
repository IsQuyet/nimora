'use client'

import { useRef, useState, type ChangeEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowDownIcon, ArrowUpIcon, DownloadIcon, PlusIcon, Trash2Icon, UploadIcon } from 'lucide-react'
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
import { Input, Label, Textarea } from '@/components/primitives/field'
import { SITE_LOCALE_PREFERENCES, useI18n, type LocalePreference } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import {
  serializeSiteConfigBundle,
  type ProjectEntry,
  type SiteConfig,
  type SiteEnvironmentStatus,
  type SocialLink,
  type WorkExperienceEntry,
} from '../site-model'
import { importSiteConfigAction, saveSiteConfigAction } from '../server/actions/site'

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
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState(false)
  const [pendingImportSource, setPendingImportSource] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{
    status: 'success' | 'error'
    message: string
    signInRequired?: boolean
  } | null>(null)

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

  function addProject() {
    updateConfig(current => {
      const existing = new Set(current.projects.map(item => item.id))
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

  function addExperience() {
    updateConfig(current => {
      const existing = new Set(current.workExperience.map(item => item.id))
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

  async function handleSave() {
    if (saving || importing) return
    setSaving(true)
    setFeedback(null)
    try {
      const result = await saveSiteConfigAction(config)
      if (result.status === 'success') {
        setConfig(result.config)
        setFeedback({ status: 'success', message: 'Site settings saved.' })
        router.refresh()
      } else {
        setFeedback({
          status: 'error',
          message: result.message,
          signInRequired: 'signInRequired' in result ? result.signInRequired : undefined,
        })
      }
    } catch {
      setFeedback({ status: 'error', message: 'Could not save site settings. Please try again.' })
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
      setFeedback({ status: 'error', message: 'Fix invalid fields before exporting site.json.' })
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
      setFeedback({ status: 'error', message: 'Could not read or import site.json.' })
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
        setFeedback({ status: 'success', message: 'Site configuration imported from JSON.' })
        router.refresh()
      } else {
        setFeedback({
          status: 'error',
          message: result.message,
          signInRequired: 'signInRequired' in result ? result.signInRequired : undefined,
        })
      }
    } catch {
      setFeedback({ status: 'error', message: 'Could not read or import site.json.' })
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border bg-card p-5 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">Runtime & storage status</h2>
          <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs text-secondary-foreground">
            {environment.deployMode} ({environment.providerLabel})
          </span>
        </div>
        <dl className="mt-4 grid grid-cols-1 gap-3 text-muted-foreground sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs uppercase">Local disk</dt>
            <dd className="text-foreground">{environment.hasPersistentDisk ? 'Persistent' : 'Ephemeral'}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase">Database</dt>
            <dd className="text-foreground">{environment.databaseConfigured ? 'Connected' : 'Missing'}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase">Media storage</dt>
            <dd className="text-foreground">
              {environment.mediaStorageConfigured ? 'Ready' : 'Not configured'}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase">Admin OAuth</dt>
            <dd className="text-foreground">{environment.authConfigured ? 'Configured' : 'Disabled'}</dd>
          </div>
        </dl>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-4 border-y py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={handleExportJson} disabled={saving || importing}>
            <DownloadIcon />
            Export site.json
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportJson}
            className="sr-only"
            aria-label="Import site.json"
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={saving || importing}
          >
            <UploadIcon />
            {importing ? 'Importing…' : 'Import site.json'}
          </Button>
        </div>

        <Button type="button" onClick={handleSave} disabled={saving || importing}>
          {saving ? 'Saving…' : 'Save site settings'}
        </Button>
      </div>

      {feedback && (
        <div
          role={feedback.status === 'error' ? 'alert' : 'status'}
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-muted/50 px-4 py-3 text-sm"
        >
          <span>{feedback.message}</span>
          {feedback.signInRequired && (
            <Button asChild size="sm" variant="outline">
              <Link href={routes.admin.login}>Sign in</Link>
            </Button>
          )}
        </div>
      )}

      <section className="space-y-4 rounded-2xl border p-5">
        <h2 className="font-medium">Site metadata</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="site-name">Site name</Label>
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
            <Label htmlFor="site-description">Site description</Label>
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
            <select
              id="site-default-locale"
              value={config.site.defaultLocale ?? 'auto'}
              onChange={event => {
                const value = event.target.value as LocalePreference
                updateConfig(current => ({
                  ...current,
                  site: {
                    ...current.site,
                    defaultLocale: SITE_LOCALE_PREFERENCES.includes(value) ? value : 'auto',
                  },
                }))
              }}
              className="flex h-10 w-full max-w-xs rounded-lg border border-input bg-background px-3 py-2 text-sm outline-offset-2 outline-ring focus-visible:outline-2"
            >
              <option value="auto">{t.nav.localeAuto}</option>
              <option value="en">{t.nav.localeEn}</option>
              <option value="zh">{t.nav.localeZh}</option>
            </select>
            <p className="text-sm text-muted-foreground">{t.siteSettings.defaultLocaleHint}</p>
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border p-5">
        <h2 className="font-medium">Profile & social links</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="profile-name">Display name</Label>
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
            <Label htmlFor="profile-role">Role</Label>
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
            <Label htmlFor="profile-email">Email</Label>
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
          <Label htmlFor="profile-description">Introduction</Label>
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
            <h3 className="text-sm font-medium">Social links</h3>
            <Button type="button" size="sm" variant="outline" onClick={addSocialLink}>
              <PlusIcon />
              Add link
            </Button>
          </div>
          {config.profile.socialLinks.length === 0 ? (
            <p className="text-sm text-muted-foreground">No social links configured.</p>
          ) : (
            <ul className="space-y-2">
              {config.profile.socialLinks.map((social, index) => (
                <li key={index} className="grid grid-cols-1 gap-2 rounded-xl border p-3 sm:grid-cols-[1fr_2fr_auto]">
                  <Input
                    aria-label={`Social label ${index + 1}`}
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
                    aria-label={`Social URL ${index + 1}`}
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
                      aria-label="Move social link up"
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
                      aria-label="Move social link down"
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
                      aria-label="Remove social link"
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
            <h2 className="font-medium">Selected projects</h2>
            <p className="text-sm text-muted-foreground">
              Manage project entries stored in the database. Order and section visibility can still be curated in Homepage.
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={addProject}>
            <PlusIcon />
            Add project
          </Button>
        </div>

        {config.projects.length === 0 ? (
          <p className="text-sm text-muted-foreground">No projects configured.</p>
        ) : (
          <ul className="space-y-4">
            {config.projects.map((project, index) => (
              <li key={index} className="space-y-3 rounded-xl border p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">Project #{index + 1}</span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Move project up"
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
                      aria-label="Move project down"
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
                      aria-label="Remove project"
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
                    <Label htmlFor={`project-id-${index}`}>ID</Label>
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
                    <Label htmlFor={`project-name-${index}`}>Name</Label>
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
                    <Label htmlFor={`project-link-${index}`}>Link</Label>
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
                    <Label htmlFor={`project-video-${index}`}>Preview video URL (optional)</Label>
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
                  <Label htmlFor={`project-desc-${index}`}>Description</Label>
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
            <h2 className="font-medium">Work experience</h2>
            <p className="text-sm text-muted-foreground">
              Manage work experience entries stored in the database.
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={addExperience}>
            <PlusIcon />
            Add experience
          </Button>
        </div>

        {config.workExperience.length === 0 ? (
          <p className="text-sm text-muted-foreground">No work experience configured.</p>
        ) : (
          <ul className="space-y-4">
            {config.workExperience.map((job, index) => (
              <li key={index} className="space-y-3 rounded-xl border p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">Experience #{index + 1}</span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Move experience up"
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
                      aria-label="Move experience down"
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
                      aria-label="Remove experience"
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
                    <Label htmlFor={`exp-id-${index}`}>ID</Label>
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
                    <Label htmlFor={`exp-company-${index}`}>Company</Label>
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
                    <Label htmlFor={`exp-title-${index}`}>Title</Label>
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
                    <Label htmlFor={`exp-start-${index}`}>Start</Label>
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
                    <Label htmlFor={`exp-end-${index}`}>End</Label>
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
                    <Label htmlFor={`exp-link-${index}`}>Link</Label>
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
