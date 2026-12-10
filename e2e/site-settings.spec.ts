import { parseSiteConfigBundle } from '../modules/site/site-model'
import { test, expect } from './fixtures'

test('管理员通过 /admin/settings/site 修改站点资料并导出 JSON 后，首页、页头与页面标题实时生效', async ({ page, browser, login, runtime }) => {
  await login()
  await page.goto('/admin/settings/system')
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Runtime & storage status', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Master Key & Encryption', exact: true })).toBeVisible()

  await page.goto('/admin/settings/access')
  await expect(page.getByRole('heading', { name: 'Signed-in accounts', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Site-wide IP blacklist', exact: true })).toBeVisible()

  await page.goto('/admin/settings/preferences')
  await expect(page.getByRole('heading', { name: 'Site preferences', exact: true })).toBeVisible()

  await page.goto('/admin/settings/site')
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()

  await page.getByLabel('Site name', { exact: true }).fill('Quyet Notes')
  await page.getByLabel('Site description', { exact: true }).fill('Minimal personal space.')
  await page.getByLabel('Display name', { exact: true }).fill('Quyet')
  await page.getByLabel('Role', { exact: true }).fill('Software Engineer')
  await page.getByLabel('Email', { exact: true }).fill('quyet@example.com')
  await page.getByLabel('Introduction', { exact: true }).fill('Exploring software craft and AI-native tools.')

  await page.getByRole('button', { name: 'Add link', exact: true }).click()
  await page.getByLabel('Social label 1', { exact: true }).fill('GitHub')
  await page.getByLabel('Social URL 1', { exact: true }).fill('https://github.com/IsQuyet/nimora')

  await page.getByRole('button', { name: 'Add project', exact: true }).click()
  const projectDialog = page.getByRole('dialog')
  await projectDialog.getByLabel('Name', { exact: true }).fill('Nimora')
  await projectDialog.getByLabel('Link', { exact: true }).fill('https://github.com/IsQuyet/nimora')
  await projectDialog.getByLabel('Description', { exact: true }).fill('Personal publishing platform.')
  await projectDialog.getByRole('button', { name: 'Apply', exact: true }).click()
  await expect(projectDialog).toBeHidden()

  await page.getByRole('button', { name: 'Save site settings', exact: true }).first().click()
  await expect(page.getByText('Site settings saved.', { exact: true })).toBeVisible()

  // 验证浏览器导出 site.json 结构合法且包含刚保存的数据。
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export site.json', exact: true }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('site.json')
  const stream = await download.createReadStream()
  const chunks: Buffer[] = []
  if (stream) {
    for await (const chunk of stream) chunks.push(Buffer.from(chunk))
  }
  const exported = parseSiteConfigBundle(Buffer.concat(chunks).toString('utf8'))
  expect(exported.status).toBe('success')
  if (exported.status === 'success') {
    expect(exported.value.site.name).toBe('Quyet Notes')
    expect(exported.value.projects.map(item => item.name)).toEqual(['Nimora'])
  }

  // 匿名访客打开首页能看到页头名称、标题元数据、个人简介、社交链接与 Selected projects。
  const visitor = await browser.newContext()
  try {
    const home = await visitor.newPage()
    await home.goto(`${runtime.origin}/`)
    await expect(home).toHaveTitle('Quyet Notes')
    await expect(home.locator('header')).toContainText('Quyet')
    await expect(home.getByRole('heading', { name: 'Quyet', level: 1 })).toBeVisible()
    await expect(home.getByText('Software Engineer', { exact: true })).toBeVisible()
    await expect(home.getByRole('main').getByRole('link', { name: 'GitHub', exact: true })).toBeVisible()
    await expect(home.getByRole('link', { name: 'quyet@example.com', exact: true })).toBeVisible()
    await expect(home.getByRole('main').getByRole('link', { name: /Nimora/ })).toBeVisible()
    await expect(home.getByRole('heading', { name: 'Nimora', level: 3 })).toBeVisible()
  } finally {
    await visitor.close()
  }
})
