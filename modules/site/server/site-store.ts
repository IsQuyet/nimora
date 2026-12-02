import { asc, eq } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { DEFAULT_PROFILE, DEFAULT_SITE } from '../data'
import {
  SITE_SETTINGS_SCHEMA_VERSION,
  bootstrapSeedStateSchema,
  projectEntrySchema,
  siteInfoSchema,
  siteProfileSchema,
  workExperienceEntrySchema,
  type BootstrapSeedState,
  type ParsedSiteConfigInput,
  type ProjectEntry,
  type SiteConfig,
  type WorkExperienceEntry,
} from '../site-model'
import { siteEntries, siteSettings } from './schema'

export const SITE_SETTING_KEY = 'site'
export const PROFILE_SETTING_KEY = 'profile'
export const BOOTSTRAP_SEED_KEY = 'bootstrap_seed'

export type SiteStore = {
  getConfig(): Promise<SiteConfig>
  saveConfig(input: ParsedSiteConfigInput): Promise<void>
  getSeedState(): Promise<BootstrapSeedState>
  saveSeedState(state: BootstrapSeedState): Promise<void>
}

export function createSiteStore(database: AppDatabase): SiteStore {
  async function getConfig(): Promise<SiteConfig> {
    // 顺序读取以兼容 PGlite 单连接串行约束
    const settingsRows = await database.select().from(siteSettings)
    const entryRows = await database
      .select()
      .from(siteEntries)
      .orderBy(asc(siteEntries.sortOrder), asc(siteEntries.id))

    const settingsByKey = new Map(settingsRows.map(row => [row.key, row.value]))
    const rawSite = settingsByKey.get(SITE_SETTING_KEY)
    const rawProfile = settingsByKey.get(PROFILE_SETTING_KEY)

    const site = rawSite
      ? siteInfoSchema.catch(DEFAULT_SITE).parse(rawSite)
      : DEFAULT_SITE
    const profile = rawProfile
      ? siteProfileSchema.catch(DEFAULT_PROFILE).parse(rawProfile)
      : DEFAULT_PROFILE

    const projects: ProjectEntry[] = []
    const workExperience: WorkExperienceEntry[] = []

    for (const row of entryRows) {
      if (row.kind === 'project') {
        const parsed = projectEntrySchema.safeParse({ id: row.id, ...row.payload })
        if (parsed.success) projects.push(parsed.data)
      } else if (row.kind === 'experience') {
        const parsed = workExperienceEntrySchema.safeParse({ id: row.id, ...row.payload })
        if (parsed.success) workExperience.push(parsed.data)
      }
    }

    return { site, profile, projects, workExperience }
  }

  async function saveConfig(input: ParsedSiteConfigInput): Promise<void> {
    await database.transaction(async transaction => {
      const now = new Date().toISOString()

      for (const [key, value] of [
        [SITE_SETTING_KEY, input.site],
        [PROFILE_SETTING_KEY, input.profile],
      ] as const) {
        await transaction
          .insert(siteSettings)
          .values({
            key,
            schemaVersion: SITE_SETTINGS_SCHEMA_VERSION,
            value: value as unknown as Record<string, unknown>,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: siteSettings.key,
            set: {
              schemaVersion: SITE_SETTINGS_SCHEMA_VERSION,
              value: value as unknown as Record<string, unknown>,
              updatedAt: now,
            },
          })
      }

      await transaction.delete(siteEntries)

      const entries = [
        ...input.projects.map(({ id, ...payload }, index) => ({
          id,
          kind: 'project' as const,
          schemaVersion: SITE_SETTINGS_SCHEMA_VERSION,
          sortOrder: index,
          payload: payload as Record<string, unknown>,
          updatedAt: now,
        })),
        ...input.workExperience.map(({ id, ...payload }, index) => ({
          id,
          kind: 'experience' as const,
          schemaVersion: SITE_SETTINGS_SCHEMA_VERSION,
          sortOrder: index,
          payload: payload as Record<string, unknown>,
          updatedAt: now,
        })),
      ]

      if (entries.length > 0) {
        await transaction.insert(siteEntries).values(entries)
      }
    })
  }

  async function getSeedState(): Promise<BootstrapSeedState> {
    const [row] = await database
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, BOOTSTRAP_SEED_KEY))
      .limit(1)
    if (!row) return { coreSeededAt: null, gallerySeededAt: null }
    return bootstrapSeedStateSchema.catch({ coreSeededAt: null, gallerySeededAt: null }).parse(row.value)
  }

  async function saveSeedState(state: BootstrapSeedState): Promise<void> {
    const now = new Date().toISOString()
    const normalized = bootstrapSeedStateSchema.parse(state)
    await database
      .insert(siteSettings)
      .values({
        key: BOOTSTRAP_SEED_KEY,
        schemaVersion: SITE_SETTINGS_SCHEMA_VERSION,
        value: normalized as unknown as Record<string, unknown>,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: {
          schemaVersion: SITE_SETTINGS_SCHEMA_VERSION,
          value: normalized as unknown as Record<string, unknown>,
          updatedAt: now,
        },
      })
  }

  return { getConfig, saveConfig, getSeedState, saveSeedState }
}
