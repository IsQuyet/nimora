import { expect, test, snapshot, uploadPost, withWritingStore } from './fixtures'
import { createTestDraft, publishTestDraft } from '../test/post-commands'

test('编辑区实时展示 Gutter 变更标记并通过历史抽屉预览差异，不写入服务器', async ({ page, login, runtime }) => {
  await login()
  const published = await withWritingStore(runtime, async writer => {
    const draft = await createTestDraft(writer, {
      title: 'Published title',
      description: 'Published summary',
      body: '# Published body\n\nKeep line\n\nRemoved block\n\n| Name | Value |\n| --- | --- |\n| Old | 1 |',
    })
    return publishTestDraft(writer, draft)
  })
  await page.goto(`/admin/posts/${published.id}`)
  await expect(page.getByText('No unsaved changes.', { exact: true })).toBeVisible()
  const baseline = await snapshot(runtime, published.id)

  const body = page.getByRole('textbox', { name: 'Body', exact: true })
  await body.click()
  await body.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  await body.evaluate(el => {
    const dt = new DataTransfer()
    dt.setData('text/plain', '# Current body\n\nKeep line\n\n| Name | Value |\n| --- | --- |\n| New | 2 |\n\nAdded line')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  })
  await expect(page.locator('[data-diff-gutter="modify"]').first()).toBeVisible()
  await expect(page.locator('[data-diff-gutter="add"]').first()).toBeVisible()
  await expect(page.locator('[data-diff-gutter="delete"]').first()).toBeAttached()
  await expect(page.getByText('Unsaved changes. Not saved to the server.', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: /^History/ }).click()
  await expect(page.getByRole('button', { name: 'Preview', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Preview', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Source', exact: true }).last()).toBeVisible()
  expect(await snapshot(runtime, published.id)).toEqual(baseline)
})

test('后台历史工作台默认展示 GitHub 左右源码对比并支持切换成文对照', async ({ page, login, runtime }) => {
  await login()
  const published = await withWritingStore(runtime, async writer => {
    const draft = await createTestDraft(writer, {
      title: 'Published title',
      description: 'Published summary',
      body: '# Published body\n\nOld text line',
    })
    return publishTestDraft(writer, draft)
  })
  await page.goto(`/admin/posts/${published.id}`)
  const body = page.getByRole('textbox', { name: 'Body', exact: true })
  await body.click()
  await body.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  await body.evaluate(el => {
    const dt = new DataTransfer()
    dt.setData('text/plain', '# Updated body\n\nNew text line')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  })
  await uploadPost(page, 'save')
  await expect(page.getByText('Draft saved.')).toBeVisible()

  await page.goto(`/admin/posts/${published.id}/history`)
  const comparison = page.getByRole('region', { name: 'Rendered version comparison' })
  const splitTable = comparison.getByRole('table', { name: 'Source Diff' })
  await expect(splitTable).toContainText('Old text line')
  await expect(splitTable).toContainText('New text line')

  await comparison.getByRole('button', { name: 'Rendered', exact: true }).click()
  await expect(comparison.getByRole('article', { name: 'Published version' })).toContainText('Old text line')
  await expect(comparison.getByRole('article', { name: 'Selected revision' })).toContainText('New text line')
})
