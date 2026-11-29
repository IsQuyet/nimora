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

  // 1. 普通 GitHub 用户登录并回到文章页：顶栏只看到 Account menu（无 Admin），可提交纯文本评论
  await page.goto(postPath)
  await signInAsMember(page, runtime.origin, postPath)
  await expect(page).toHaveURL(new RegExp(`/blog/${post.id}$`))
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Admin menu', exact: true })).toHaveCount(0)

  const commentsSection = page.getByRole('region', { name: 'Comments' })
  await commentsSection.getByPlaceholder('Write a comment in plain text…').fill('这是一条仅作者和本人可见的评论 **raw**')
  await commentsSection.getByRole('button', { name: 'Post comment', exact: true }).click()

  await expect(commentsSection.getByText('这是一条仅作者和本人可见的评论 **raw**')).toBeVisible()
  await expect(commentsSection.getByText('Visible to you & author')).toBeVisible()

  // 2. 匿名访客打开同一篇文章：看不到未精选的 pending 评论
  const guestContext = await browser.newContext()
  const guestPage = await guestContext.newPage()
  await guestPage.goto(`${runtime.origin}${postPath}`)
  const guestComments = guestPage.getByRole('region', { name: 'Comments' })
  await expect(guestComments.getByText('这是一条仅作者和本人可见的评论 **raw**')).toHaveCount(0)
  await expect(guestComments.getByText('No curated comments yet.')).toBeVisible()

  // 3. 管理员登录后台 /admin/comments 精选公开评论，并在设置页开启访客 AI 配额（未配模型也应保存成功）
  const adminContext = await browser.newContext()
  const adminPage = await adminContext.newPage()
  await adminPage.goto(runtime.origin)
  await signIn(adminPage, runtime.origin)

  await adminPage.goto(`${runtime.origin}/admin/comments`)
  await expect(adminPage.getByText('这是一条仅作者和本人可见的评论 **raw**')).toBeVisible()
  await adminPage.getByRole('button', { name: 'Publish', exact: true }).click()
  await expect(adminPage.getByText('已精选公开该评论。')).toBeVisible()

  // 匿名访客刷新文章页后现在可见已精选评论
  await guestPage.reload()
  await expect(guestPage.getByText('这是一条仅作者和本人可见的评论 **raw**')).toBeVisible()
  await guestContext.close()

  // 4. 管理员在 Settings -> Agent 开启访客 AI 对话与配额，普通用户可打开全站只读抽屉查看配额
  await adminPage.goto(`${runtime.origin}/admin/settings/agent`)
  await adminPage.getByLabel('Enable public read-only AI assistant for signed-in visitors').check()
  await adminPage.getByRole('button', { name: 'Save quota policy', exact: true }).click()
  await expect(adminPage.getByText('已更新访客 AI 配额策略。')).toBeVisible()
  await adminContext.close()

  await page.reload()
  const agentTrigger = page.getByRole('button', { name: 'Agent assistant', exact: true })
  await expect(agentTrigger).toBeVisible()
  await agentTrigger.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/20\/20 reqs/)).toBeVisible()
})
