import { z } from 'zod'
import { SITE_LOCALE_PREFERENCES, type LocalePreference } from '@/lib/i18n/locales'
import { accentThemeSchema, type AccentTheme } from '@/lib/theme-accent'

export const SITE_CONFIG_FORMAT = 'nimora-site/v1'
export const SITE_SETTINGS_SCHEMA_VERSION = 1

export type SiteInfo = {
  name: string
  description: string
  defaultLocale?: LocalePreference
  editorDiffGutter?: boolean
  accent?: AccentTheme
}

export type SocialLink = {
  label: string
  link: string
}

export type ProfileInfo = {
  name: string
  role: string
  description: string
  email: string
  socialLinks: SocialLink[]
}

export type ProjectEntry = {
  id: string
  name: string
  description: string
  link: string
  video: string
}

export type WorkExperienceEntry = {
  id: string
  company: string
  title: string
  start: string
  end: string
  link: string
}

export type SiteConfig = {
  site: SiteInfo
  profile: ProfileInfo
  projects: ProjectEntry[]
  workExperience: WorkExperienceEntry[]
}

export type BootstrapSeedState = {
  coreSeededAt: string | null
  gallerySeededAt: string | null
}

export type SiteEnvironmentStatus = {
  deployMode: 'self-hosted' | 'serverless'
  providerLabel: string
  hasPersistentDisk: boolean
  databaseConfigured: boolean
  mediaStorageConfigured: boolean
  authConfigured: boolean
}

function isSafeLink(value: string) {
  if (!value) return false
  if ((value.startsWith('/') && !value.startsWith('//')) || value.startsWith('#')) return true
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

const safeLinkSchema = z
  .string()
  .trim()
  .min(1, { error: 'Enter a link URL.' })
  .max(500, { error: 'Link URL must be 500 characters or fewer.' })
  .refine(isSafeLink, { error: 'Use an http://, https://, or relative / link.' })

const optionalSafeLinkSchema = z
  .string()
  .trim()
  .max(500, { error: 'Link URL must be 500 characters or fewer.' })
  .refine(value => value === '' || isSafeLink(value), {
    error: 'Use an http://, https://, or relative / link.',
  })

const entryIdSchema = z
  .string()
  .trim()
  .min(1, { error: 'Enter an entry ID.' })
  .max(100, { error: 'Entry ID must be 100 characters or fewer.' })
  .regex(/^[a-zA-Z0-9._-]+$/, { error: 'Use letters, numbers, dots, underscores, or hyphens for entry IDs.' })

export const siteInfoSchema = z.object({
  name: z.string().trim().min(1, { error: 'Enter a site name.' }).max(120),
  description: z.string().trim().max(320).default(''),
  defaultLocale: z.enum(SITE_LOCALE_PREFERENCES).optional(),
  editorDiffGutter: z.boolean().optional(),
  accent: accentThemeSchema.optional(),
}).strict()

export const socialLinkSchema = z.object({
  label: z.string().trim().min(1, { error: 'Enter a social link label.' }).max(60),
  link: safeLinkSchema,
}).strict()

export const siteProfileSchema = z.object({
  name: z.string().trim().min(1, { error: 'Enter a display name.' }).max(120),
  role: z.string().trim().max(160).default(''),
  description: z.string().trim().max(1000).default(''),
  email: z.union([z.literal(''), z.string().trim().email({ error: 'Enter a valid email address.' }).max(200)]).default(''),
  socialLinks: z.array(socialLinkSchema).max(20).default([]),
}).strict()

export const projectEntrySchema = z.object({
  id: entryIdSchema,
  name: z.string().trim().min(1, { error: 'Enter a project name.' }).max(120),
  description: z.string().trim().max(500).default(''),
  link: safeLinkSchema,
  video: optionalSafeLinkSchema.default(''),
}).strict()

export const workExperienceEntrySchema = z.object({
  id: entryIdSchema,
  company: z.string().trim().min(1, { error: 'Enter a company or organization name.' }).max(120),
  title: z.string().trim().min(1, { error: 'Enter a role title.' }).max(120),
  start: z.string().trim().min(1, { error: 'Enter a start date.' }).max(40),
  end: z.string().trim().min(1, { error: 'Enter an end date.' }).max(40),
  link: safeLinkSchema,
}).strict()

function ensureUniqueEntryIds(
  projects: ReadonlyArray<{ id: string }>,
  workExperience: ReadonlyArray<{ id: string }>,
  context: z.RefinementCtx,
) {
  const seen = new Set<string>()
  for (const item of projects) {
    if (seen.has(item.id)) {
      context.addIssue({
        code: 'custom',
        path: ['projects'],
        message: `Duplicate entry ID "${item.id}".`,
      })
      return
    }
    seen.add(item.id)
  }
  for (const item of workExperience) {
    if (seen.has(item.id)) {
      context.addIssue({
        code: 'custom',
        path: ['workExperience'],
        message: `Duplicate entry ID "${item.id}".`,
      })
      return
    }
    seen.add(item.id)
  }
}

export const siteConfigInputSchema = z.object({
  site: siteInfoSchema,
  profile: siteProfileSchema,
  projects: z.array(projectEntrySchema).max(50),
  workExperience: z.array(workExperienceEntrySchema).max(50),
}).strict().superRefine((value, context) => {
  ensureUniqueEntryIds(value.projects, value.workExperience, context)
})

export const siteConfigBundleSchema = z.object({
  format: z.literal(SITE_CONFIG_FORMAT).default(SITE_CONFIG_FORMAT),
  site: siteInfoSchema,
  profile: siteProfileSchema,
  projects: z.array(projectEntrySchema).max(50).default([]),
  workExperience: z.array(workExperienceEntrySchema).max(50).default([]),
}).strict().superRefine((value, context) => {
  ensureUniqueEntryIds(value.projects, value.workExperience, context)
})

export const bootstrapSeedStateSchema = z.object({
  coreSeededAt: z.string().nullable().default(null),
  gallerySeededAt: z.string().nullable().default(null),
}).strict()

export type SaveSiteConfigInput = z.input<typeof siteConfigInputSchema>
export type ParsedSiteConfigInput = z.output<typeof siteConfigInputSchema>

export function parseSiteConfigBundle(source: string):
  | { status: 'success'; value: ParsedSiteConfigInput }
  | { status: 'invalid'; message: string } {
  let raw: unknown
  try {
    raw = JSON.parse(source)
  } catch {
    return { status: 'invalid', message: 'Upload a valid JSON file.' }
  }

  const parsed = siteConfigBundleSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      status: 'invalid',
      message: parsed.error.issues[0]?.message ?? 'Site configuration JSON is invalid.',
    }
  }

  const { site, profile, projects, workExperience } = parsed.data
  return {
    status: 'success',
    value: { site, profile, projects, workExperience },
  }
}

export function serializeSiteConfigBundle(config: SiteConfig): string {
  const validated = siteConfigBundleSchema.parse({
    format: SITE_CONFIG_FORMAT,
    site: config.site,
    profile: config.profile,
    projects: config.projects,
    workExperience: config.workExperience,
  })
  return `${JSON.stringify(validated, null, 2)}\n`
}
