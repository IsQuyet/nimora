import type { Page } from '@playwright/test'
import { mediaUploadResponseSchema } from '../modules/media/model'
import { expect } from './fixtures'

export async function addPhoto(page: Page, name: string, buffer: Buffer) {
  const gallery = page.getByRole('region', { name: 'Gallery management', exact: true })
  await gallery.getByRole('button', { name: 'Add photo', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const [response] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith('/api/admin/media') && res.request().method() === 'POST'),
    dialog.getByLabel('Upload new image', { exact: true }).setInputFiles({ name, mimeType: 'image/png', buffer }),
  ])
  expect(response.status()).toBe(200)
  const result = mediaUploadResponseSchema.parse(await response.json())
  if (result.status !== 'success') throw new Error('画廊图片上传失败')
  return { dialog, media: result.media }
}
