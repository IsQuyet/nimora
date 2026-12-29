import { expect, pushPost, snapshot, switchToVisual, test, withWritingStore } from './fixtures'
import { createTestPost } from '../test/post-commands'

test('编辑区实时展示 Gutter 变更标记并通过历史抽屉预览块级差异，不写入服务器', async ({ page, login, runtime }) => {
  await login()
  const post = await withWritingStore(runtime, writer =>
    createTestPost(writer, {
      title: 'Published title',
      body: '## Published body\n\nKeep line\n\nRemoved block\n\n| Name | Value |\n| --- | --- |\n| Old | 1 |',
    }),
  )
  await page.goto(`/admin/posts/${post.id}`)
  await expect(page.getByRole('textbox', { name: 'Body', exact: true })).toBeVisible()
  const baseline = await snapshot(runtime, post.id)

  const body = await switchToVisual(page)
  await body.click()
  await body.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  await body.evaluate(el => {
    const dt = new DataTransfer()
    dt.setData('text/plain', '## Current body\n\nKeep line\n\n| Name | Value |\n| --- | --- |\n| New | 2 |\n\nAdded line')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  })
  await expect(page.locator('[data-diff-gutter="modify"]').first()).toBeVisible()
  await expect(page.locator('[data-diff-gutter="add"]').first()).toBeVisible()
  await expect(page.locator('[data-diff-gutter="delete"]').first()).toBeAttached()

  await page.getByRole('button', { name: /^History/ }).click()
  const drawer = page.getByRole('dialog')
  await expect(drawer.getByRole('button', { name: 'Visual', exact: true })).toBeVisible()
  await drawer.getByRole('button', { name: 'Visual', exact: true }).click()
  await expect(drawer.getByRole('button', { name: 'View source diff', exact: true }).first()).toBeVisible()
  expect(await snapshot(runtime, post.id)).toEqual(baseline)
})

test('版本历史工作台默认渲染块级对比，支持单块展开源码 Diff 与整篇切换源码视图', async ({
  page,
  login,
  runtime,
}) => {
  await login()
  const post = await withWritingStore(runtime, writer =>
    createTestPost(writer, {
      title: 'Published title',
      body: '## First section\n\nOld text line\n\nUnchanged tail.',
    }),
  )
  await page.goto(`/admin/posts/${post.id}`)
  await page.getByRole('textbox', { name: 'Body', exact: true }).fill('## First section\n\nNew text line\n\nUnchanged tail.')
  await pushPost(page)
  await expect(page.getByText('Article updated.', { exact: true }).first()).toBeVisible()

  await page.goto(`/admin/posts/${post.id}/history`)
  const list = page.getByRole('list', { name: 'Revisions' })
  // 选择旧版本与当前版本对比
  await list.locator(':scope > li').nth(1).getByRole('link').first().click()
  const comparison = page.getByRole('region', { name: 'Compared' })
  await expect(comparison).toContainText('Old')
  await expect(comparison).toContainText('New')
  await expect(comparison).toContainText('text line')

  // 单块展开源码 Diff，其余块维持渲染态
  const toggleBtn = comparison.getByRole('button', { name: 'View source diff', exact: true }).first()
  await toggleBtn.click()
  await expect(comparison.getByRole('button', { name: 'Hide source diff', exact: true }).first()).toBeVisible()

  // 切换到整篇源码 Diff 视图
  await comparison.getByRole('radio', { name: 'Source', exact: true }).click()
  await expect(comparison.locator('table').first()).toContainText('Old text line')
})
