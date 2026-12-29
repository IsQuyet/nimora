import { type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { eq } from 'drizzle-orm'
import { createTestImage } from '../test/media-fixtures'
import { mediaAssets } from '../modules/media/server/schema'
import { postVersionMedia } from '../modules/posts/server/schema'
import { mediaUploadResponseSchema } from '../modules/media/model'
import { openDatabase } from '../lib/server/database'
import { createTestPost } from '../test/post-commands'
import { test, expect, snapshot, expectSource, switchToVisual, pushPost, withWritingStore } from './fixtures'

let pngBytes: Buffer

test.beforeAll(async () => {
  pngBytes = await createTestImage()
})

async function openImageAndSelectFile(page: Page, name: string) {
  const insert = page.getByRole('button', { name: 'Insert', exact: true })
  await insert.click()
  const menu = page.getByRole('listbox', { name: 'Insert Markdown block' })
  await expect(menu).toBeInViewport()
  await menu.getByRole('option', { name: /Image/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Insert image' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Choose image', { exact: true }).setInputFiles({
    name,
    mimeType: 'image/png',
    buffer: pngBytes,
  })
  return dialog
}

async function openSourceImageAndSelectFile(page: Page, name: string) {
  await page.getByRole('button', { name: 'Image', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Insert image' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Choose image', { exact: true }).setInputFiles({
    name,
    mimeType: 'image/png',
    buffer: pngBytes,
  })
  return dialog
}

test('上传图片在光标处插入原生 Markdown，仅在 Push 到公开文章后才允许匿名读取', async ({
  page,
  browser,
  login,
  runtime,
}) => {
  await login()
  const post = await withWritingStore(runtime, writer =>
    createTestPost(writer, { title: 'Image article', body: 'Before after' }),
  )
  await page.goto(`/admin/posts/${post.id}`)
  const baseline = await snapshot(runtime, post.id)
  const body = await switchToVisual(page)
  await body.press('ControlOrMeta+End')

  const uploadResponse = page.waitForResponse(
    response => response.url().endsWith('/api/admin/media') && response.request().method() === 'POST',
  )
  await openImageAndSelectFile(page, 'tiny.png')
  const uploaded = await uploadResponse
  expect(uploaded.status()).toBe(200)
  const result = mediaUploadResponseSchema.parse(await uploaded.json())
  expect(result).toMatchObject({ status: 'success', media: { mediaType: 'image/webp', width: 2, height: 3 } })
  if (result.status !== 'success') throw new Error('The upload must succeed.')
  const mediaId = result.media.id
  const mediaUrl = result.media.url
  await expect(body.locator(`img[src="${mediaUrl}"]`)).toBeVisible()
  await expectSource(page, `Before after ![tiny](${mediaUrl})`)
  await switchToVisual(page)
  expect(await snapshot(runtime, post.id)).toEqual(baseline)

  // 未 Push 到公开文章前匿名不可访问
  const anonymous = await browser.newContext()
  try {
    const privateResponse = await anonymous.request.get(`${runtime.origin}${mediaUrl}`)
    expect(privateResponse.status()).toBe(404)
    expect((await privateResponse.body()).byteLength).toBe(0)
  } finally {
    await anonymous.close()
  }

  await pushPost(page)
  await expect(page.getByText('Article updated.', { exact: true }).first()).toBeVisible()
  const pushed = await snapshot(runtime, post.id)
  expect(pushed.versions.at(-1)?.body).toBe(`Before after ![tiny](${mediaUrl})`)

  const publicReader = await browser.newContext()
  let storedBytes: Buffer
  try {
    const publicResponse = await publicReader.request.get(`${runtime.origin}${mediaUrl}`)
    expect(publicResponse.status()).toBe(200)
    expect(publicResponse.headers()['content-type']).toBe('image/webp')
    expect(publicResponse.headers()['x-content-type-options']).toBe('nosniff')
    storedBytes = await publicResponse.body()
  } finally {
    await publicReader.close()
  }

  const image = await sharp(storedBytes).metadata()
  expect(image.format).toBe('webp')
  expect(image.width).toBe(2)
  expect(image.height).toBe(3)
  expect(image.exif).toBeUndefined()
  const database = await openDatabase(runtime.databaseUrl)
  try {
    const [asset] = await database.select().from(mediaAssets).where(eq(mediaAssets.id, mediaId))
    expect(asset.sha256).toBe(createHash('sha256').update(storedBytes).digest('hex'))
    expect(
      await database.select().from(postVersionMedia).where(eq(postVersionMedia.mediaId, mediaId)),
    ).toHaveLength(1)
  } finally {
    await database.close()
  }
})

test('上传期间继续输入并移动光标，响应仍插入跟随原文移动的位置', async ({ page, login, runtime }) => {
  await login()
  const post = await withWritingStore(runtime, writer =>
    createTestPost(writer, { title: 'Typing during upload', body: 'Before after' }, { visibility: 'private' }),
  )
  await page.goto(`/admin/posts/${post.id}`)
  const baseline = await snapshot(runtime, post.id)
  const body = await switchToVisual(page)
  await body.press('ControlOrMeta+End')
  const stored = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  let mediaUrl = ''
  await page.route('**/api/admin/media', async route => {
    const response = await route.fetch()
    const result = mediaUploadResponseSchema.parse(await response.json())
    if (result.status !== 'success') throw new Error('The upload must succeed.')
    mediaUrl = result.media.url
    stored.resolve()
    await release.promise
    await route.fulfill({ response })
  })
  await openImageAndSelectFile(page, 'tiny.png')
  await stored.promise
  try {
    await page.keyboard.press('Escape')
    await body.click()
    await page.keyboard.press('ControlOrMeta+Home')
    await page.keyboard.press('Home')
    await body.pressSequentially('Prefix ')
    await page.keyboard.press('ControlOrMeta+Home')
  } finally {
    release.resolve()
  }
  await expect(body.locator(`img[src="${mediaUrl}"]`)).toBeVisible()
  await expectSource(page, `Prefix Before after ![tiny](${mediaUrl})`)
  expect(await snapshot(runtime, post.id)).toEqual(baseline)
})

test('服务器已接收但响应中断时，只有明确重试才核对同一媒体身份', async ({ page, login, runtime }) => {
  await login()
  const post = await withWritingStore(runtime, writer =>
    createTestPost(writer, { title: 'Retry image', body: 'Before after' }, { visibility: 'private' }),
  )
  await page.goto(`/admin/posts/${post.id}`)
  const baseline = await snapshot(runtime, post.id)
  const body = await switchToVisual(page)
  await body.press('ControlOrMeta+End')
  const uploadedIds: string[] = []
  await page.route('**/api/admin/media', async route => {
    const response = await route.fetch()
    const result = mediaUploadResponseSchema.parse(await response.json())
    if (result.status !== 'success') throw new Error('The upload must succeed.')
    uploadedIds.push(result.media.id)
    if (uploadedIds.length === 1) await route.abort('failed')
    else await route.fulfill({ response })
  })
  await openImageAndSelectFile(page, 'tiny.png')
  await expect(page.getByRole('button', { name: 'Retry upload', exact: true })).toBeVisible()
  expect(uploadedIds).toHaveLength(1)
  expect(await snapshot(runtime, post.id)).toEqual(baseline)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(body.locator('img[src^="/media/"]')).toHaveCount(0)
  expect(uploadedIds).toHaveLength(1)
  await page.getByRole('button', { name: 'Retry upload', exact: true }).click()
  const url = `/media/${uploadedIds[0]}`
  await expect(body.locator(`img[src="${url}"]`)).toBeVisible()
  expect(uploadedIds).toEqual([uploadedIds[0], uploadedIds[0]])
  await expectSource(page, `Before after ![tiny](${url})`)
  expect(await snapshot(runtime, post.id)).toEqual(baseline)
})

test('后台媒体库展示引用关系，并仅允许删除未被引用的图片', async ({ page, context, login, runtime }) => {
  await login()
  await page.goto('/admin/posts/new')

  // 上传第一张图片并 Push 为公开文章（应显示 Public 引用且不可删除）
  await page.getByRole('button', { name: 'Metadata', exact: true }).click()
  await page.getByLabel('Title', { exact: true }).fill('Media library post')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  const usedResponse = page.waitForResponse(
    response => response.url().endsWith('/api/admin/media') && response.request().method() === 'POST',
  )
  await openSourceImageAndSelectFile(page, 'used.png')
  const used = mediaUploadResponseSchema.parse(await (await usedResponse).json())
  if (used.status !== 'success') throw new Error('Expected first upload to succeed.')
  await expect(page.getByRole('dialog', { name: 'Insert image' })).toBeHidden()
  await pushPost(page, { mode: 'create', visibility: 'public' })
  await expect(page.getByText('Article created.', { exact: true }).first()).toBeVisible()

  // 上传第二张图片但不 Push（应显示 Not referenced 且可删除）
  await page.goto('/admin/posts/new')
  const orphanResponse = page.waitForResponse(
    response => response.url().endsWith('/api/admin/media') && response.request().method() === 'POST',
  )
  await openSourceImageAndSelectFile(page, 'orphan.png')
  const orphan = mediaUploadResponseSchema.parse(await (await orphanResponse).json())
  if (orphan.status !== 'success') throw new Error('Expected second upload to succeed.')
  await expect(page.getByRole('dialog', { name: 'Insert image' })).toBeHidden()

  const mediaPage = await context.newPage()
  await mediaPage.goto('/admin/media')
  await expect(mediaPage.getByRole('heading', { name: 'Media & Gallery', exact: true })).toBeVisible()
  const mediaList = mediaPage.getByRole('list', { name: 'Media assets' })
  const usedCard = mediaList.locator(':scope > li', { hasText: 'used.png' })
  const orphanCard = mediaList.locator(':scope > li', { hasText: 'orphan.png' })

  await expect(usedCard.getByRole('link', { name: 'Media library post' })).toBeVisible()
  await expect(usedCard.getByRole('link', { name: 'Public', exact: true })).toBeVisible()
  await expect(usedCard.getByRole('button', { name: 'Delete' })).toHaveCount(0)

  await expect(orphanCard.getByText('Not referenced', { exact: true })).toBeVisible()
  await orphanCard.getByRole('button', { name: 'Delete', exact: true }).click()
  const dialog = mediaPage.getByRole('alertdialog')
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(orphanCard).toHaveCount(0)
  await expect(usedCard).toBeVisible()

  expect((await mediaPage.request.get(`${runtime.origin}${orphan.media.url}`)).status()).toBe(404)
  await mediaPage.close()
})
