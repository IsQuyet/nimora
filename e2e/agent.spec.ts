import { createTestDraft } from '../test/post-commands'
import { expect, test, withWritingStore } from './fixtures'

const desktop = { width: 1280, height: 800 }
const phone = { width: 390, height: 800 }

test('未登录访客不显示顶栏 Agent 入口且访问设置页跳转登录', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Agent assistant', exact: true })).toBeHidden()

  await page.goto('/admin/settings/agent')
  await expect(page).toHaveURL(/\/login$/)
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

  // 校验独立后台顶栏的一级工作区导航与头像菜单，然后导航到 Settings → Agent
  const adminNav = page.getByRole('navigation', { name: 'Admin navigation', exact: true })
  await expect(adminNav.getByRole('link', { name: 'Overview', exact: true })).toBeVisible()
  await expect(adminNav.getByRole('link', { name: 'Posts', exact: true })).toBeVisible()
  await expect(adminNav.getByRole('link', { name: 'Media & Gallery', exact: true })).toBeVisible()
  await expect(adminNav.getByRole('link', { name: 'Comments', exact: true })).toBeVisible()
  await expect(adminNav.getByRole('link', { name: 'Settings', exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Admin menu', exact: true }).click()
  const adminMenu = page.getByRole('menu')
  await expect(adminMenu.getByRole('menuitem', { name: 'New draft', exact: true })).toBeVisible()
  await expect(adminMenu.getByRole('menuitem', { name: 'Import Markdown', exact: true })).toBeVisible()
  await expect(adminMenu.getByRole('menuitem', { name: 'Guide', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.goto('/admin/settings/agent')
  await expect(adminNav.getByRole('link', { name: 'Settings', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', { name: 'Agent', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Model availability & public scope', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Public AI & Circuit Breaker', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Agent assistant', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  await page.goto('/admin/settings/system')
  await expect(page.getByRole('heading', { name: 'Official providers', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Third-party providers', exact: true })).toBeVisible()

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
