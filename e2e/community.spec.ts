import assert from 'node:assert/strict'
import { z } from 'zod'
import { expect, signIn, test, withWritingStore } from './fixtures'
import { createTestDraft, publishTestDraft } from '../test/post-commands'

async function signInAsMember(page: import('@playwright/test').Page, origin: string, callbackURL: string) {
  const response = await page.request.post(`${origin}/api/auth/sign-in/social`, {
    headers: { origin },
    data: { provider: 'github', callbackURL, errorCallbackURL: callbackURL },
  })
  expect(response.ok()).toBe(true)
  const authorization = z.object({ url: z.url() }).parse(await response.json())
  const state = new URL(authorization.url).searchParams.get('state')
  assert.ok(state)
  await page.goto(`${origin}/api/auth/callback/github?code=member&state=${encodeURIComponent(state)}`)
}

test('普通 GitHub 用户评论（默认仅本人与作者可见）到管理员精选公开，及公开 AI 配额抽屉全链路', async ({
  browser,
  page,
  runtime,
}) => {
  const post = await withWritingStore(runtime, async writer => {
    const draft = await createTestDraft(writer, {
      title: 'Community E2E Article',
      description: 'Testing member auth, quota and comments',
      body: 'Published post body for comments.',
    })
    return publishTestDraft(writer, draft)
  })

  const postPath = `/blog/${post.id}`

  // 1. 普通 GitHub 用户登录并回到文章页：顶栏只看到 Account menu（无 Admin），且看不到 Edit this post；可提交纯文本评论
  await page.goto(postPath)
  await signInAsMember(page, runtime.origin, postPath)
  await expect(page).toHaveURL(new RegExp(`/blog/${post.id}$`))
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Admin menu', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Edit this post', exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Comments', exact: true }).click()
  const commentsSection = page.getByRole('region', { name: 'Comments' })
  await commentsSection.getByPlaceholder('Write a comment in plain text…').fill('这是一条仅作者和本人可见的评论 **raw**')
  await commentsSection.getByRole('button', { name: 'Post comment', exact: true }).click()

  await expect(commentsSection.getByText('这是一条仅作者和本人可见的评论 **raw**')).toBeVisible()
  await expect(commentsSection.getByText('Visible to you & author')).toBeVisible()

  // 2. 匿名访客访问 /admin 时直接跳转登录页且不闪现后台导航，打开文章也看不到未精选评论
  const guestContext = await browser.newContext()
  const guestPage = await guestContext.newPage()
  await guestPage.goto(`${runtime.origin}/admin`)
  await expect(guestPage).toHaveURL(/\/login/)
  await expect(guestPage.getByRole('button', { name: 'Admin menu', exact: true })).toHaveCount(0)
  await expect(guestPage.getByRole('navigation', { name: 'Settings sections' })).toHaveCount(0)

  await guestPage.goto(`${runtime.origin}${postPath}`)
  await guestPage.getByRole('button', { name: 'Comments', exact: true }).click()
  const guestComments = guestPage.getByRole('region', { name: 'Comments' })
  await expect(guestComments.getByText('这是一条仅作者和本人可见的评论 **raw**')).toHaveCount(0)
  await expect(guestComments.getByText('No curated comments yet.')).toBeVisible()

  // 3. 管理员登录后台 /admin/comments 精选公开评论，并在文章页回复一条二级评论；随后配置访客 AI 配额
  const adminContext = await browser.newContext()
  const adminPage = await adminContext.newPage()
  await adminPage.goto(runtime.origin)
  await signIn(adminPage, runtime.origin)

  await adminPage.goto(`${runtime.origin}/admin/comments`)
  await expect(adminPage.getByRole('main').getByText('这是一条仅作者和本人可见的评论 **raw**')).toBeVisible()
  await adminPage.getByRole('button', { name: 'Publish', exact: true }).click()
  await expect(adminPage.getByText('Comment curated and published.')).toBeVisible()

  await adminPage.goto(`${runtime.origin}${postPath}`)
  await adminPage.getByRole('button', { name: 'Comments', exact: true }).click()
  const adminComments = adminPage.getByRole('region', { name: 'Comments' })
  await adminComments.getByRole('button', { name: 'Reply', exact: true }).first().click()
  await adminComments.getByPlaceholder(/Reply to @/).fill('Admin level-2 reply')
  await adminComments.getByRole('button', { name: 'Send reply', exact: true }).click()
  await expect(adminComments.getByText('Admin level-2 reply')).toBeVisible()

  // 对二级回复继续点击回复：自动归并到一级主评论下并显示 @被回复人
  await adminComments.getByRole('button', { name: 'Reply', exact: true }).nth(1).click()
  await adminComments.getByPlaceholder('Reply to @Local administrator…').fill('Nested follow-up flattened')
  await adminComments.getByRole('button', { name: 'Send reply', exact: true }).click()
  await expect(adminComments.getByText('Nested follow-up flattened')).toBeVisible()
  await expect(adminComments.getByText('@Local administrator').first()).toBeVisible()

  // 匿名访客刷新文章页并打开评论抽屉后现在可见已精选评论与作者两级扁平回复
  await guestPage.reload()
  await guestPage.getByRole('button', { name: 'Comments', exact: true }).click()
  await expect(guestPage.getByText('这是一条仅作者和本人可见的评论 **raw**')).toBeVisible()
  await expect(guestPage.getByText('Admin level-2 reply')).toBeVisible()
  await expect(guestPage.getByText('Nested follow-up flattened')).toBeVisible()
  await expect(guestPage.getByText('@Local administrator').first()).toBeVisible()
  await guestContext.close()

  // 4. 管理员在 Settings -> System 注册供应商与模型，再到 Settings -> Agent 开启公开只读与断路器，匿名与已登录访客均可免门禁打开 AI 抽屉
  await adminPage.goto(`${runtime.origin}/admin/settings/system`)
  await expect(adminPage.getByRole('heading', { level: 1 })).toBeVisible()
  await adminPage.getByLabel('OpenAI API key', { exact: true }).fill('sk-e2e-public-placeholder')
  await adminPage.getByRole('button', { name: 'Save', exact: true }).first().click()
  await expect(adminPage.getByText('Saved OpenAI.')).toBeVisible()

  await adminPage.getByRole('button', { name: 'Add model manually', exact: true }).click()
  const modelDialog = adminPage.getByRole('dialog')
  await modelDialog.locator('#manual-model-id').fill('gpt-4.1-mini')
  await modelDialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(adminPage.getByText('Added gpt-4.1-mini.')).toBeVisible()
  await expect(modelDialog).toBeHidden()

  await adminPage.goto(`${runtime.origin}/admin/settings/agent`)
  const publicModelToggle = adminPage.getByLabel('Public', { exact: true })
  await publicModelToggle.click()
  await expect(publicModelToggle).toBeChecked()
  await adminPage.getByLabel('Enable public read-only AI assistant (no login required)').check()
  await adminPage.getByRole('button', { name: 'Save circuit breaker policy', exact: true }).click()
  await expect(adminPage.getByText('Visitor AI quota policy saved.')).toBeVisible()
  await adminContext.close()

  // 未登录匿名访客同样免登录直通公开 AI 抽屉
  const anonContext = await browser.newContext()
  const anonPage = await anonContext.newPage()
  await anonPage.goto(`${runtime.origin}${postPath}`)
  const anonAgentTrigger = anonPage.getByRole('button', { name: 'Agent assistant', exact: true })
  await expect(anonAgentTrigger).toBeVisible()
  await anonAgentTrigger.click()
  const anonDialog = anonPage.getByRole('dialog')
  await expect(anonDialog.getByText(/500\/500 reqs/)).toBeVisible()
  await expect(anonDialog.getByRole('button', { name: 'Sign in with GitHub' })).toHaveCount(0)
  await anonContext.close()

  await page.reload()
  await page.getByRole('button', { name: 'Comments', exact: true }).click()
  await expect(commentsSection.getByText('Nested follow-up flattened')).toBeVisible()
  await page.keyboard.press('Escape')

  const agentTrigger = page.getByRole('button', { name: 'Agent assistant', exact: true })
  await expect(agentTrigger).toBeVisible()
  await agentTrigger.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/500\/500 reqs/)).toBeVisible()
  await page.keyboard.press('Escape')

  // 5. 通过桌面端统一 ⚙️ 偏好设置切换站点语言为简体中文并在刷新后持久化
  await page.getByRole('button', { name: 'Preferences', exact: true }).click()
  await page.getByRole('combobox', { name: 'Language', exact: true }).click()
  await page.getByRole('option', { name: '简体中文', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '评论', exact: true }).click()
  await expect(page.getByRole('heading', { name: '评论' })).toBeVisible()
  await expect(page.getByRole('button', { name: '发表评论', exact: true })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: '评论', exact: true }).click()
  await expect(page.getByRole('heading', { name: '评论' })).toBeVisible()
})
