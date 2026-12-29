import { createTestPost } from '../test/post-commands'
import { expect, isPushRequest, pushPost, snapshot, test, withStore, withWritingStore } from './fixtures'

test('不主动保存绝不写入服务器或自动留稿；Ctrl+S 存入全局 5 份本地草稿箱且满 5 份显式选覆盖', async ({
  page,
  context,
  login,
}) => {
  const pushRequests: string[] = []
  context.on('request', req => {
    if (isPushRequest(req)) pushRequests.push(req.url())
  })

  await login()
  await page.goto('/admin/posts/new')

  // 随手输入不保存，不触发任何 Push 请求也不自动写入草稿箱
  await page.getByLabel('Body', { exact: true }).fill('Temporary unsubmitted scratchpad')
  await page.waitForTimeout(600)
  expect(pushRequests).toHaveLength(0)

  await page.getByRole('button', { name: /^History/ }).click()
  const drawer = page.getByRole('dialog')
  await expect(drawer.getByText('No saved local drafts on this device.')).toBeVisible()
  await page.keyboard.press('Escape')

  // 显式保存 5 份独立完整本地草稿（一视同仁校验标题），服务器仍无任何写请求
  for (let i = 1; i <= 5; i += 1) {
    await page.goto('/admin/posts/new')
    await page.getByRole('button', { name: 'Metadata', exact: true }).click()
    await page.getByLabel('Title', { exact: true }).fill(`Local Draft ${i}`)
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    await page.getByLabel('Body', { exact: true }).fill(`Local body content ${i}`)
    await page.keyboard.press('ControlOrMeta+s')
    await expect(page.getByText('Saved to local drafts.', { exact: true }).first()).toBeVisible()
  }
  expect(pushRequests).toHaveLength(0)

  // 新开页尝试保存第 6 份 -> 弹出满 5 份选择框，显式覆盖其中一份
  await page.goto('/admin/posts/new')
  await page.getByRole('button', { name: 'Metadata', exact: true }).click()
  await page.getByLabel('Title', { exact: true }).fill('Sixth Draft')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await page.getByLabel('Body', { exact: true }).fill('Sixth draft body')
  await page.keyboard.press('ControlOrMeta+s')

  const fullDialog = page.getByRole('dialog', { name: 'Local draft box is full (5 / 5)' })
  await expect(fullDialog).toBeVisible()
  await fullDialog.getByRole('button', { name: 'Overwrite', exact: true }).first().click()
  await expect(fullDialog).toBeHidden()
  await expect(page.getByText('Saved to local drafts.', { exact: true }).first()).toBeVisible()
  expect(pushRequests).toHaveLength(0)

  // 刷新后草稿箱仍保留 5 份且可载入编辑器
  await page.reload()
  await page.getByRole('button', { name: /^History/ }).click()
  const historyDrawer = page.getByRole('dialog')
  await expect(historyDrawer.getByText('Sixth Draft')).toBeVisible()
  await historyDrawer.getByRole('button', { name: 'Open', exact: true }).first().click()
  await expect(page.getByLabel('Body', { exact: true })).toHaveValue('Sixth draft body')
  expect(pushRequests).toHaveLength(0)
})

test('任意本地草稿可自由 Push 为新建私密文章或替换任意已有服务器文章（保留目标 UUID 与可见性）', async ({
  page,
  browser,
  login,
  runtime,
}) => {
  const initialPostIds = new Set((await withStore(runtime, store => store.listPosts())).map(p => p.id))
  const existing = await withWritingStore(runtime, writer =>
    createTestPost(writer, {
      title: 'Existing Public Target',
      date: '2025-05-01',
      body: 'Original target body.',
    }),
  )

  await login()
  await page.goto('/admin/posts/new')
  await page.getByRole('button', { name: 'Metadata', exact: true }).click()
  await page.getByLabel('Title', { exact: true }).fill('Independent Private Draft')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await page.getByLabel('Body', { exact: true }).fill('Fresh content to push.')

  // 1. 先 Push 为新私密文章，匿名访客无法访问且不泄露内容
  await pushPost(page, { mode: 'create', visibility: 'private' })
  await expect(page).toHaveURL(/\/admin\/posts\/[0-9a-f-]{36}$/)
  const privateId = new URL(page.url()).pathname.split('/').at(-1)!
  const anon = await browser.newContext()
  try {
    const anonPage = await anon.newPage()
    await anonPage.goto(`${runtime.origin}/blog/${privateId}`)
    await expect(anonPage.getByRole('heading', { name: 'Page not found', exact: true })).toBeVisible()
    await expect(anonPage.locator('body')).not.toContainText('Fresh content to push.')
  } finally {
    await anon.close()
  }

  // 2. 在新建页用一份新内容显式替换已有公开文章 existing：保留目标 UUID、公开状态与原有日期
  await page.goto('/admin/posts/new')
  await page.getByRole('button', { name: 'Metadata', exact: true }).click()
  await page.getByLabel('Title', { exact: true }).fill('Replaced Target Title')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await page.getByLabel('Body', { exact: true }).fill('Replacement body content.')

  await page.getByRole('button', { name: 'Push', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Push to server' })
  await dialog.getByRole('button', { name: 'Replace existing article', exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Target article', exact: true }).click()
  await page.getByRole('option', { name: /Existing Public Target/ }).click()
  await expect(dialog.getByText(/This target article is currently PUBLIC/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Push', exact: true }).click()
  await expect(dialog).toBeHidden()

  const updated = await snapshot(runtime, existing.id)
  expect(updated.posts[0].visibility).toBe('public')
  expect(updated.versions).toHaveLength(2)
  expect(updated.versions[1].title).toBe('Replaced Target Title')
  expect(updated.versions[1].date).toBe('2025-05-01')
  expect(updated.versions[1].body).toBe('Replacement body content.')

  const addedPostIds = (await withStore(runtime, store => store.listPosts()))
    .map(p => p.id)
    .filter(id => !initialPostIds.has(id))
  expect(addedPostIds.sort()).toEqual([existing.id, privateId].sort())
})
