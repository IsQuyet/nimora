import { z } from 'zod'
import { SITE_LOCALE_PREFERENCES, type LocalePreference } from '@/lib/i18n/locales'
import { accentThemeSchema, type AccentTheme } from '@/lib/theme-accent'

export const SITE_CONFIG_FORMAT = 'nimora-site/v1'
export const SITE_SETTINGS_SCHEMA_VERSION = 1

const ENTRY_ID_MAX_LENGTH = 100

/**
 * 基于源条目 ID 生成满足 `entryIdSchema` 且在 `existingIds` 中唯一的副本 ID。
 * 连续复制同一条目时自动递增后缀（`-copy` → `-copy-2`），避免叠加出 `-copy-copy`。
 */
export function nextCopyEntryId(
  sourceId: string,
  fallbackPrefix: string,
  existingIds: ReadonlySet<string>,
): string {
  const sanitized = sourceId
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-copy(?:-\d+)?$/, '')
  const rawBase = sanitized || fallbackPrefix

  const makeCandidate = (suffix: string) => {
    const maxBaseLength = Math.max(1, ENTRY_ID_MAX_LENGTH - suffix.length)
    const clipped =
      rawBase.slice(0, maxBaseLength).replace(/-+$/, '') ||
      fallbackPrefix.slice(0, maxBaseLength)
    return `${clipped}${suffix}`
  }

  const first = makeCandidate('-copy')
  if (!existingIds.has(first)) return first

  let index = 2
  while (existingIds.has(makeCandidate(`-copy-${index}`))) {
    index += 1
  }
  return makeCandidate(`-copy-${index}`)
}

export type SiteInfo = {
  name: string
  description: string
  defaultLocale?: LocalePreference
  editorDiffGutter?: boolean
  accent?: AccentTheme
}

export type SitePreferences = {
  defaultLocale: LocalePreference
  editorDiffGutter: boolean
  accent: AccentTheme
}

export const DEFAULT_SITE_PREFERENCES: SitePreferences = {
  defaultLocale: 'auto',
  editorDiffGutter: true,
  accent: { mode: 'neutral' },
}

export const sitePreferencesSchema = z.object({
  defaultLocale: z.enum(SITE_LOCALE_PREFERENCES).default('auto'),
  editorDiffGutter: z.boolean().default(true),
  accent: accentThemeSchema.default({ mode: 'neutral' }),
}).strict()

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

export function formatSiteConfigIssue(
  issue: z.ZodIssue | undefined,
  fallback: string,
): string {
  if (!issue) return fallback
  const [section, index] = issue.path
  if (typeof index === 'number') {
    if (section === 'projects') return `Project #${index + 1}: ${issue.message}`
    if (section === 'workExperience') return `Work experience #${index + 1}: ${issue.message}`
  }
  if (section === 'profile' && issue.path[1] === 'socialLinks' && typeof issue.path[2] === 'number') {
    return `Social link #${issue.path[2] + 1}: ${issue.message}`
  }
  return issue.message || fallback
}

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
      message: formatSiteConfigIssue(parsed.error.issues[0], 'Site configuration JSON is invalid.'),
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
