'use server'

import { revalidatePath } from 'next/cache'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { withAdmin } from '@/modules/auth/server/admin'
import type { MediaStorageSettingsInput, MediaStorageSettingsView } from '../../model'
import {
  saveMediaStorageSettings,
  testMediaStorageConnection,
  type MediaStorageConnectionResult,
} from '../storage-settings'

export type SaveMediaStorageResult =
  | { status: 'success'; settings: MediaStorageSettingsView }
  | { status: 'error'; message: string; signInRequired?: boolean }

export async function saveMediaStorageSettingsAction(
  input: MediaStorageSettingsInput,
): Promise<SaveMediaStorageResult> {
  const result = await withAdmin(async () => {
    try {
      const settings = await withDatabase(database => saveMediaStorageSettings(database, input))
      revalidatePath(routes.admin.home)
      revalidatePath(routes.admin.media)
      revalidatePath(routes.admin.settingsStorage)
      return { status: 'success' as const, settings }
    } catch (error) {
      return {
        status: 'error' as const,
        message: error instanceof Error ? error.message : '保存存储配置失败。',
      }
    }
  })

  if (!result.authorized) {
    return { status: 'error', message: '请先以管理员身份登录。', signInRequired: true }
  }
  return result.value
}

export async function testMediaStorageConnectionAction(
  input: MediaStorageSettingsInput,
): Promise<MediaStorageConnectionResult & { signInRequired?: boolean }> {
  const result = await withAdmin(() =>
    withDatabase(database => testMediaStorageConnection(database, input)),
  )
  if (!result.authorized) {
    return { ok: false, message: '请先以管理员身份登录。', signInRequired: true }
  }
  return result.value
}
