'use server'

import { revalidatePath } from 'next/cache'
import { routes } from '@/lib/routes'
import { runAdminAction, type AdminActionError } from '@/modules/auth/server/admin-action'
import {
  formatSiteConfigIssue,
  parseSiteConfigBundle,
  siteConfigInputSchema,
  type SaveSiteConfigInput,
  type SiteConfig,
} from '../../site-model'
import { withAdminSiteStore } from '../site'
import type { SiteStore } from '../site-store'

export type SaveSiteConfigFeedback =
  | { status: 'success'; config: SiteConfig }
  | { status: 'invalid'; message: string }
  | AdminActionError

export async function saveSiteConfigAction(
  input: SaveSiteConfigInput,
): Promise<SaveSiteConfigFeedback> {
  return runAdminAction<SiteStore, Exclude<SaveSiteConfigFeedback, AdminActionError>>(
    withAdminSiteStore,
    {
      unauthorizedMessage: 'Sign in to manage site settings.',
      errorLog: '[site:config] Failed to save site settings:',
      errorMessage: 'Could not save site settings. Please try again.',
    },
    async store => {
      const parsed = siteConfigInputSchema.safeParse(input)
      if (!parsed.success) {
        return {
          status: 'invalid',
          message: formatSiteConfigIssue(parsed.error.issues[0], 'Check site settings and try again.'),
        }
      }
      await store.saveConfig(parsed.data)
      const config = await store.getConfig()
      revalidatePath('/', 'layout')
      revalidatePath(routes.home)
      revalidatePath(routes.admin.home)
      revalidatePath(routes.admin.settingsSite)
      revalidatePath(routes.admin.settingsHomepage)
      return { status: 'success', config }
    },
  )
}

export async function importSiteConfigAction(source: string): Promise<SaveSiteConfigFeedback> {
  return runAdminAction<SiteStore, Exclude<SaveSiteConfigFeedback, AdminActionError>>(
    withAdminSiteStore,
    {
      unauthorizedMessage: 'Sign in to import site settings.',
      errorLog: '[site:config] Failed to import site settings:',
      errorMessage: 'Could not import site settings. Please try again.',
    },
    async store => {
      const parsed = parseSiteConfigBundle(source)
      if (parsed.status === 'invalid') {
        return { status: 'invalid', message: parsed.message }
      }
      await store.saveConfig(parsed.value)
      const config = await store.getConfig()
      revalidatePath('/', 'layout')
      revalidatePath(routes.home)
      revalidatePath(routes.admin.home)
      revalidatePath(routes.admin.settingsSite)
      revalidatePath(routes.admin.settingsHomepage)
      return { status: 'success', config }
    },
  )
}
