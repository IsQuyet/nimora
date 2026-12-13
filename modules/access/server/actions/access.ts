'use server'

import { getMessages } from '@/lib/i18n'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { revalidateUserControlMutation } from '@/lib/server/revalidate'
import { extractSafeErrorMessage } from '@/lib/server/user-facing-error'
import {
  clientIpProxyInputSchema,
  ipBlockInputSchema,
  userControlInputSchema,
  type ClientIpProxyMode,
  type ManagedUserSummary,
} from '@/modules/auth/model'
import { withAdmin } from '@/modules/auth/server/admin'
import { runAdminAction, type AdminActionError } from '@/modules/auth/server/admin-action'
import { blockIp, saveClientIpProxySettings, unblockIp } from '@/modules/auth/server/ip-controls'
import { createUserControlStore } from '@/modules/auth/server/users'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import type { AccessControlPageData } from '../../model'
import { getAccessControlData } from '../access'

function withAdminAccessDatabase<T>(operation: (database: AppDatabase) => Promise<T> | T) {
  return withAdmin(() => withDatabase(operation))
}

export type AccessControlActionResult =
  | { status: 'success'; data: AccessControlPageData; message: string }
  | AdminActionError

export type SetUserControlStatusResult =
  | { status: 'success'; user: ManagedUserSummary }
  | AdminActionError

export async function setUserControlStatusAction(
  input: unknown,
): Promise<SetUserControlStatusResult> {
  const t = getMessages(await getRequestLocale())
  return runAdminAction(
    withAdminAccessDatabase,
    {
      unauthorizedMessage: t.common.adminRequired,
      errorLog: '[access:users] Failed to update user status:',
      errorMessage: t.common.tryAgain,
    },
    async database => {
      try {
        const parsed = userControlInputSchema.safeParse(input)
        if (!parsed.success) {
          return { status: 'error' as const, message: t.common.operationFailed }
        }
        const result = await createUserControlStore(database).setUserStatus(parsed.data.userId, {
          status: parsed.data.status,
          note: parsed.data.note,
        })
        if (result.status === 'missing') {
          return { status: 'error' as const, message: t.accessControl.userNotFound }
        }
        if (result.status === 'forbidden') {
          return { status: 'error' as const, message: t.accessControl.adminCannotBeBlocked }
        }
        if (result.status !== 'success') {
          return { status: 'error' as const, message: t.common.operationFailed }
        }
        revalidateUserControlMutation()
        return { status: 'success' as const, user: result.user }
      } catch (error) {
        const safeMessage = extractSafeErrorMessage(error)
        if (safeMessage) {
          return { status: 'error' as const, message: safeMessage }
        }
        throw error
      }
    },
  )
}

export async function blockIpAction(input: {
  ip: string
  reason?: string
}): Promise<AccessControlActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAdminAction(
    withAdminAccessDatabase,
    {
      unauthorizedMessage: t.common.adminRequired,
      errorLog: '[access:ip] Failed to block IP:',
      errorMessage: t.common.tryAgain,
    },
    async database => {
      try {
        const parsed = ipBlockInputSchema.safeParse(input)
        if (!parsed.success) {
          return { status: 'error' as const, message: t.accessControl.invalidIpAddress }
        }
        await blockIp(database, parsed.data.ip, parsed.data.reason)
        const data = await getAccessControlData(database)
        revalidateUserControlMutation()
        return {
          status: 'success' as const,
          data,
          message: t.accessControl.blockedIpFeedback(parsed.data.ip.trim()),
        }
      } catch (error) {
        const safeMessage = extractSafeErrorMessage(error)
        if (safeMessage) {
          return { status: 'error' as const, message: safeMessage }
        }
        throw error
      }
    },
  )
}

export async function unblockIpAction(ip: string): Promise<AccessControlActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAdminAction(
    withAdminAccessDatabase,
    {
      unauthorizedMessage: t.common.adminRequired,
      errorLog: '[access:ip] Failed to unblock IP:',
      errorMessage: t.common.tryAgain,
    },
    async database => {
      try {
        const trimmed = typeof ip === 'string' ? ip.trim() : ''
        if (!trimmed) {
          return { status: 'error' as const, message: t.common.operationFailed }
        }
        await unblockIp(database, trimmed)
        const data = await getAccessControlData(database)
        revalidateUserControlMutation()
        return {
          status: 'success' as const,
          data,
          message: t.accessControl.unblockedIpFeedback(trimmed),
        }
      } catch (error) {
        const safeMessage = extractSafeErrorMessage(error)
        if (safeMessage) {
          return { status: 'error' as const, message: safeMessage }
        }
        throw error
      }
    },
  )
}

export async function saveClientIpProxySettingsAction(input: {
  mode: ClientIpProxyMode
  customHeader?: string
}): Promise<AccessControlActionResult> {
  const t = getMessages(await getRequestLocale())
  return runAdminAction(
    withAdminAccessDatabase,
    {
      unauthorizedMessage: t.common.adminRequired,
      errorLog: '[access:proxy] Failed to save client IP proxy settings:',
      errorMessage: t.common.tryAgain,
    },
    async database => {
      try {
        const parsed = clientIpProxyInputSchema.safeParse(input)
        if (!parsed.success) {
          return { status: 'error' as const, message: t.accessControl.invalidProxyHeader }
        }
        await saveClientIpProxySettings(database, parsed.data)
        const data = await getAccessControlData(database)
        revalidateUserControlMutation()
        return {
          status: 'success' as const,
          data,
          message: t.accessControl.proxySettingsSaved,
        }
      } catch (error) {
        const safeMessage = extractSafeErrorMessage(error)
        if (safeMessage) {
          return { status: 'error' as const, message: safeMessage }
        }
        throw error
      }
    },
  )
}
