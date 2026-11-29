import { createTestDraft } from '../test/post-commands'
import { expect, test, withWritingStore } from './fixtures'

const desktop = { width: 1280, height: 800 }
const phone = { width: 390, height: 800 }

test('未登录访客不显示顶栏 Agent 入口且访问设置页跳转登录', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Agent assistant', exact: true })).toBeHidden()

  await page.goto('/admin/settings/agent')
  await expect(page).toHaveURL(/\/admin\/login$/)
})

test('管理员可通过 Settings → Agent 配置页面与顶栏抽屉联动并自动识别当前文章上下文', async ({ page, login, runtime }) => {
  const draft = await withWritingStore(runtime, writer =>
    createTestDraft(writer, {
      title: 'Agent E2E Context Draft',
      description: 'Context verification',
      body: '# Context Body',
    }),
  )

  await login()
  await page.setViewportSize(desktop)

  // 后台 4 个一级导航：Overview / Posts / Media / Settings
  const adminNav = page.getByRole('navigation', { name: 'Admin sections' })
  await expect(adminNav.getByRole('link', { name: 'Overview', exact: true })).toBeVisible()
  await expect(adminNav.getByRole('link', { name: 'Posts', exact: true })).toBeVisible()
  await expect(adminNav.getByRole('link', { name: 'Media', exact: true })).toBeVisible()
  await expect(adminNav.getByRole('link', { name: 'Settings', exact: true })).toBeVisible()
  await expect(adminNav.getByRole('link', { name: 'Agent', exact: true })).toHaveCount(0)

  await page.goto('/admin/settings/agent')
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Official providers', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Third-party providers', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Agent assistant', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  // 编辑页打开全站顶栏抽屉可自动感知文章 UUID 上下文，且在桌面和手机宽度无横向溢出
  for (const viewport of [desktop, phone]) {
    await page.setViewportSize(viewport)
    await page.goto(`/admin/posts/${draft.id}`)
    const trigger = page.getByRole('button', { name: 'Agent assistant', exact: true })
    await expect(trigger).toBeVisible()
    await trigger.click()

    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('heading', { name: 'Agent assistant', exact: true })).toBeVisible()
    await expect(dialog.getByText('Agent E2E Context Draft', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  }
})
