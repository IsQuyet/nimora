import { expect, pushPost, signIn, test, withWritingStore } from './fixtures'
import { createTestPost } from '../test/post-commands'

test('管理员在文章阅读页直接就地编辑并 Push 更新，且全站 AI 抽屉实时感知编辑上下文', async ({
  browser,
  page,
  runtime,
}) => {
  const post = await withWritingStore(runtime, writer =>
    createTestPost(writer, {
      title: 'Inline Read Title',
      body: '## Overview\n\nOriginal published body.',
    }),
  )

  // 未登录访客只读阅读页，看不到 Edit inline
  const guestContext = await browser.newContext()
  const guestPage = await guestContext.newPage()
  await guestPage.goto(`${runtime.origin}/blog/${post.id}`)
  await expect(guestPage.getByRole('button', { name: 'Edit inline', exact: true })).toHaveCount(0)
  await guestContext.close()

  // 管理员登录并进入文章公开阅读页点击「Edit inline」
  await page.goto(runtime.origin)
  await signIn(page, runtime.origin)
  await page.goto(`${runtime.origin}/blog/${post.id}`)

  // 阅读态主栏边界基准（等待就地编辑入口就绪后再测量）
  await expect(page.getByRole('button', { name: 'Edit inline', exact: true })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('heading', { name: 'Inline Read Title', level: 1 })).toBeVisible()
  const readingMainBox = await page.locator('[data-pane="main"]').filter({ visible: true }).boundingBox()

  await page.getByRole('button', { name: 'Edit inline', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Exit editing', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Inline Read Title', level: 1 })).toBeVisible()
  const editingMainBox = await page.locator('[data-pane="main"]').filter({ visible: true }).boundingBox()
  expect(editingMainBox?.x).toBe(readingMainBox?.x)
  expect(editingMainBox?.width).toBe(readingMainBox?.width)
  await expect(page.getByRole('button', { name: 'View & comment', exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Metadata', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Metadata' })).toBeVisible()
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Inline Read Title')
  await page.getByLabel('Title', { exact: true }).fill('Updated Inline Title')
  await page.getByLabel('Category', { exact: true }).fill('Engineering')
  await page.getByLabel('Tags', { exact: true }).fill('tiptap')
  await page.getByLabel('Tags', { exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  const body = page.getByRole('textbox', { name: 'Body', exact: true })
  await body.click()
  await body.press('ControlOrMeta+End')
  await page.keyboard.type('\n\nAdded in inline mode.')

  // 工具栏与全站 AI 抽屉应直接挂载并感知当前文章编辑上下文
  await expect(page.getByRole('toolbar', { name: 'Markdown formatting' })).toBeVisible()
  await page.getByRole('button', { name: 'Agent assistant', exact: true }).click()
  await expect(page.getByRole('dialog').getByText('Updated Inline Title')).toBeVisible()
  await page.keyboard.press('Escape')

  await pushPost(page)
  await expect(page.getByText('Article updated.', { exact: true }).first()).toBeVisible()

  await page.getByRole('button', { name: 'Exit editing', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Updated Inline Title', level: 1 })).toBeVisible()
  await expect(page.getByText('Engineering', { exact: true })).toBeVisible()
  await expect(page.getByText('#tiptap', { exact: true })).toBeVisible()
  await expect(page.getByText('Added in inline mode.')).toBeVisible()

  await page.goto(`${runtime.origin}/blog`)
  await expect(page.getByText('Engineering', { exact: true })).toBeVisible()
  await expect(page.getByText('#tiptap', { exact: true })).toBeVisible()
})
