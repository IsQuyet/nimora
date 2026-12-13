import { createTestDraft, publishTestDraft } from '../test/post-commands'
import { test, expect, withWritingStore } from './fixtures'

const phone = { width: 390, height: 800 }
const desktop = { width: 1280, height: 800 }

test('宽屏的栏目在页头，窄屏的栏目收进侧边导航，同一栏目只出现在一处', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/')
  const pinned = page.getByRole('navigation', { name: 'Main' })
  await expect(pinned.getByRole('link', { name: 'Blog', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open navigation' })).toBeHidden()

  await page.setViewportSize(phone)
  await expect(pinned).toBeHidden()
  await page.getByRole('button', { name: 'Open navigation' }).click()
  const drawer = page.getByRole('dialog')
  await drawer.getByRole('link', { name: 'Blog', exact: true }).click()
  await expect(page).toHaveURL(/\/blog$/)
  await expect(drawer).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Blog', level: 1 })).toBeVisible()
})

test('页头、主体和页脚的内容沿同一画布对齐，各宽度下页面不出现横向滚动', async ({ page }) => {
  for (const width of [360, 390, 700, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/blog')
    const header = await page.locator('header .canvas').boundingBox()
    const footer = await page.locator('footer .canvas').boundingBox()
    expect(header && footer && header.x === footer.x && header.width === footer.width, `宽度 ${width}`).toBe(true)
    expect(header!.width, `宽度 ${width}`).toBeLessThanOrEqual(1200 + 48)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `宽度 ${width}`).toBe(true)
  }
})

test('桌面端唯一 ⚙️ 偏好浮层与移动端抽屉底部直出偏好区均支持语言、明暗、强调色与减弱动效并持久化', async ({ page }) => {
  // 1. 桌面端（1280×800）：顶栏仅保留唯一 ⚙️ 偏好设置钮（无分散语言/主题图标）
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  const header = page.locator('header')
  await expect(header.getByRole('button', { name: 'Preferences', exact: true })).toBeVisible()
  await expect(header.getByRole('button', { name: 'Language', exact: true })).toHaveCount(0)
  await expect(header.getByRole('button', { name: 'Theme', exact: true })).toHaveCount(0)

  await header.getByRole('button', { name: 'Preferences', exact: true }).click()

  // 1a. 语言下拉展示原生语言名（Autonym）并可切换持久化
  await page.getByRole('combobox', { name: 'Language', exact: true }).click()
  await expect(page.getByRole('option', { name: 'English', exact: true })).toBeVisible()
  await expect(page.getByRole('option', { name: '简体中文', exact: true })).toBeVisible()
  await page.getByRole('option', { name: '简体中文', exact: true }).click()
  // 切换语言后整页切至中文 I18nProvider，重新打开 ⚙️ 偏好设置验证语言已持久化为简体中文
  await expect(header.getByRole('button', { name: '偏好设置', exact: true })).toBeVisible()
  await header.getByRole('button', { name: '偏好设置', exact: true }).click()
  await expect(page.getByRole('combobox', { name: '语言', exact: true })).toContainText('简体中文')
  await expect(page.getByRole('button', { name: '恢复默认: 语言', exact: true })).toBeVisible()

  // 1b. 明暗主题与强调色彼此隔离，独立生效并持久化
  const themeGroup = page.getByRole('radiogroup', { name: '主题' })
  await themeGroup.getByRole('radio', { name: '深色', exact: true }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.getByRole('button', { name: '恢复默认: 主题', exact: true })).toBeVisible()

  // 默认开启色相强调（205°），支持关闭切回纯中性（色带禁用）以及重新开启调色
  const hueSlider = page.getByRole('slider', { name: '强调色色相角度' })
  const accentSwitch = page.getByRole('switch', { name: '强调色', exact: true })
  await expect(accentSwitch).toHaveAttribute('aria-checked', 'true')
  await expect(hueSlider).toBeEnabled()
  await accentSwitch.click()
  await expect(accentSwitch).toHaveAttribute('aria-checked', 'false')
  await expect(hueSlider).toBeDisabled()
  await accentSwitch.click()
  await expect(accentSwitch).toHaveAttribute('aria-checked', 'true')
  await expect(hueSlider).toBeEnabled()
  await hueSlider.fill('165')
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'hue')

  // 1c. 减弱动效本地偏好生效并在刷新后首帧保持
  const motionGroup = page.getByRole('radiogroup', { name: '减弱动效' })
  await motionGroup.getByRole('radio', { name: '开启', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'reduce')
  await expect(page.getByRole('button', { name: '恢复默认: 减弱动效', exact: true })).toBeVisible()

  await page.reload()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'hue')
  await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'reduce')

  await header.getByRole('button', { name: '偏好设置', exact: true }).click()
  await expect(page.getByRole('radiogroup', { name: '主题' }).getByRole('radio', { name: '深色', exact: true })).toBeChecked()
  await expect(page.getByRole('radiogroup', { name: '减弱动效' }).getByRole('radio', { name: '开启', exact: true })).toBeChecked()
  await page.keyboard.press('Escape')

  // 2. 移动端（390×844）：顶栏继续由 ⚙️ 统一弹出底部全宽偏好抽屉，左侧导航抽屉保持纯粹
  await page.setViewportSize({ width: 390, height: 844 })
  await header.getByRole('button', { name: '打开导航菜单', exact: true }).click()
  const navDrawer = page.getByRole('dialog')
  await expect(navDrawer.getByRole('navigation', { name: '全部栏目' })).toBeVisible()
  await expect(navDrawer.getByRole('region', { name: '偏好设置' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(navDrawer).toBeHidden()

  const mobilePrefsBtn = header.getByRole('button', { name: '偏好设置', exact: true })
  await expect(mobilePrefsBtn).toBeVisible()
  await mobilePrefsBtn.click()

  const drawer = page.getByRole('dialog', { name: '偏好设置' })
  await expect(drawer).toBeVisible()
  await expect(drawer.getByRole('combobox', { name: '语言', exact: true })).toBeVisible()
  await expect(drawer.getByRole('radiogroup', { name: '主题' })).toBeVisible()
  await expect(drawer.getByRole('slider', { name: '强调色色相角度' })).toBeVisible()
  await expect(drawer.getByRole('radiogroup', { name: '减弱动效' })).toBeVisible()

  // 验证强调色开关关 ↔ 开无损来回切换（关闭后颜色带禁点且重新开启仍保留 165°），最后停在中性与关闭减弱动效并持久化
  const mobileAccentSwitch = drawer.getByRole('switch', { name: '强调色', exact: true })
  await expect(mobileAccentSwitch).toHaveAttribute('aria-checked', 'true')
  await mobileAccentSwitch.click()
  await expect(mobileAccentSwitch).toHaveAttribute('aria-checked', 'false')
  await expect(page.locator('html')).not.toHaveAttribute('data-accent', 'hue')
  await expect(drawer.getByRole('slider', { name: '强调色色相角度' })).toBeDisabled()
  await mobileAccentSwitch.click()
  await expect(mobileAccentSwitch).toHaveAttribute('aria-checked', 'true')
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'hue')
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent-hue'))).toBe('165')
  await mobileAccentSwitch.click()
  await expect(page.locator('html')).not.toHaveAttribute('data-accent', 'hue')
  await drawer.getByRole('radiogroup', { name: '减弱动效' }).getByRole('radio', { name: '关闭', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'normal')

  await page.reload()
  await expect(page.locator('html')).not.toHaveAttribute('data-accent', 'hue')
  await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'normal')
})

test('访客从页头进入登录页，管理员从页头菜单进入管理、新建草稿并退出', async ({ page, login }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Admin menu' })).toBeHidden()
  await page.getByRole('link', { name: 'Admin', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)

  await login()
  await page.goto('/')
  await page.getByRole('button', { name: 'Admin menu' }).click()
  await page.getByRole('menuitem', { name: 'New draft' }).click()
  await expect(page).toHaveURL(/\/admin\/posts\/new\?draft=/)

  await page.goto('/')
  await page.getByRole('button', { name: 'Admin menu' }).click()
  await page.getByRole('menuitem', { name: 'Admin dashboard' }).click()
  await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Admin menu' }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('link', { name: 'Back to homepage', exact: true })).toBeVisible()
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/login$/)
})

test('文章页在宽屏显示停靠目录并随跳转高亮，在窄屏通过吸顶标题栏下拉展开', async ({ page, runtime }) => {
  const fillers = Array.from({ length: 18 }, (_, index) => `Paragraph ${index + 1} with enough content to create scroll distance.`).join('\n\n')
  const post = await withWritingStore(runtime, async writer => {
    const draft = await createTestDraft(writer, {
      title: 'Reading layout with ToC',
      description: 'Test headings',
      body: `# Reading layout\n\n## First section\n\n${fillers}\n\n### Nested detail\n\n${fillers}\n\n## Closing notes\n\nEnd.`,
    })
    return publishTestDraft(writer, draft)
  })

  await page.setViewportSize(desktop)
  await page.goto(`/blog/${post.id}`)
  const desktopToc = page.getByRole('navigation', { name: 'On this page' })
  await expect(desktopToc).toBeVisible()
  const closingLink = desktopToc.getByRole('link', { name: 'Closing notes', exact: true })
  await closingLink.click()
  await expect(page).toHaveURL(new RegExp(`/blog/${post.id}#closing-notes$`))
  await expect(closingLink).toHaveAttribute('aria-current', 'location')

  await page.setViewportSize(phone)
  await expect(desktopToc).toBeHidden()
  await page.evaluate(() => window.scrollTo(0, 700))
  const tocToggle = page.getByRole('button', { name: /^On this page/ })
  await expect(tocToggle).toBeVisible()
  await tocToggle.click()
  const mobileToc = page.getByRole('navigation', { name: 'On this page' })
  await expect(mobileToc).toBeVisible()
  await mobileToc.getByRole('link', { name: 'First section', exact: true }).click()
  await expect(mobileToc).toBeHidden()
})

test('一屏短页面等待页脚文字切换动画时，不溢出视口产生短暂纵向滚动条', async ({ page }) => {
  await page.setViewportSize(desktop)
  await page.goto('/search')
  const initialOverflow = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)
  expect(initialOverflow).toBe(false)

  // 采样跨过 TextLoop 默认 2 秒切换周期，确认动画过程中文档高度不短暂撑破 100vh。
  const overflowed = await page.evaluate(async () => {
    const end = performance.now() + 2500
    while (performance.now() < end) {
      if (document.documentElement.scrollHeight > window.innerHeight) return true
      await new Promise(resolve => requestAnimationFrame(resolve))
    }
    return false
  })
  expect(overflowed).toBe(false)
})

test('短页面与长页面切换时保持同一视口内容宽度，不因滚动条出现而横向挤动', async ({ page, runtime }) => {
  const fillers = Array.from({ length: 24 }, (_, index) => `Paragraph ${index + 1} adding enough vertical height to require scrolling.`).join('\n\n')
  const post = await withWritingStore(runtime, async writer => {
    const draft = await createTestDraft(writer, {
      title: 'Long scrolling article',
      description: 'Compare viewport gutter stability',
      body: fillers,
    })
    return publishTestDraft(writer, draft)
  })

  await page.setViewportSize(desktop)
  await page.goto('/login')
  const shortMetrics = await page.evaluate(() => {
    const box = document.querySelector('header .canvas')!.getBoundingClientRect()
    return {
      clientWidth: document.documentElement.clientWidth,
      scrollable: document.documentElement.scrollHeight > window.innerHeight,
      headerX: box.x,
      headerWidth: box.width,
    }
  })
  expect(shortMetrics.scrollable).toBe(false)
  await expect(page.locator('[data-slot="overlay-scrollbar"]')).toHaveAttribute('data-scrollable', 'false')

  await page.goto(`/blog/${post.id}`)
  await expect(page.locator('[data-slot="overlay-scrollbar"]')).toHaveAttribute('data-scrollable', 'true')
  const longMetrics = await page.evaluate(() => {
    const box = document.querySelector('header .canvas')!.getBoundingClientRect()
    return {
      clientWidth: document.documentElement.clientWidth,
      scrollable: document.documentElement.scrollHeight > window.innerHeight,
      headerX: box.x,
      headerWidth: box.width,
    }
  })
  expect(longMetrics.scrollable).toBe(true)
  expect(longMetrics.clientWidth).toBe(shortMetrics.clientWidth)
  expect(longMetrics.headerX).toBe(shortMetrics.headerX)
  expect(longMetrics.headerWidth).toBe(shortMetrics.headerWidth)

  await page.getByRole('button', { name: 'Preferences', exact: true }).click()
  const lockedMetrics = await page.evaluate(() => {
    const box = document.querySelector('header .canvas')!.getBoundingClientRect()
    return {
      locked: document.body.getAttribute('data-scroll-locked'),
      headerX: box.x,
      headerWidth: box.width,
    }
  })
  expect(lockedMetrics.locked).toBe('1')
  expect(lockedMetrics.headerX).toBe(longMetrics.headerX)
  expect(lockedMetrics.headerWidth).toBe(longMetrics.headerWidth)
})
