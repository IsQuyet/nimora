import assert from 'node:assert/strict'
import { parseMarkdownFile } from '../modules/posts/server/file-format'
import { createTestPost, pushTestUpdate } from '../test/post-commands'
import { test, expect, pushPost, signIn, snapshot, withStore, withWritingStore } from './fixtures'

test('新建公开文章、有限 3 版本历史与截断式回退完整生效', async ({ page, browser, login, runtime }) => {
  await login()
  await page.goto('/admin/posts/new')
  await page.getByRole('button', { name: 'Metadata', exact: true }).click()
  await page.getByLabel('Title', { exact: true }).fill('Versioned Article')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await page.getByRole('textbox', { name: 'Body', exact: true }).fill('VERSION_ONE_BODY')
  await pushPost(page, { mode: 'create', visibility: 'public' })
  await expect(page).toHaveURL(/\/admin\/posts\/[0-9a-f-]{36}$/)
  const id = new URL(page.url()).pathname.split('/').at(-1)
  assert.ok(id)

  // 公开页、首页与 sitemap 立即可见
  expect(await (await page.request.get(`/blog/${id}`)).text()).toContain('VERSION_ONE_BODY')
  expect(await (await page.request.get('/')).text()).toContain('Versioned Article')
  expect(await (await page.request.get('/sitemap.xml')).text()).toContain(`/blog/${id}`)

  // 连续推送到 4 个版本，服务端仅保留最新 3 个版本
  for (const marker of ['VERSION_TWO_BODY', 'VERSION_THREE_BODY', 'VERSION_FOUR_BODY']) {
    await page.getByRole('textbox', { name: 'Body', exact: true }).fill(marker)
    await pushPost(page)
    await expect(page.getByText('Article updated.', { exact: true }).first()).toBeVisible()
  }
  const beforeRollback = await snapshot(runtime, id)
  expect(beforeRollback.versions.map(v => v.body)).toEqual([
    'VERSION_TWO_BODY',
    'VERSION_THREE_BODY',
    'VERSION_FOUR_BODY',
  ])

  // 打开历史页，选中 V3 执行截断式回退 -> V4 被移除，仅剩 V2、V3
  const v3 = beforeRollback.versions[1]
  await page.goto(`/admin/posts/${id}/history?versionId=${v3.id}`)
  await page.getByRole('button', { name: 'Roll back to this version', exact: true }).click()
  const alertDialog = page.getByRole('alertdialog')
  await alertDialog.getByRole('button', { name: 'Roll back to this version', exact: true }).click()
  await expect(page).toHaveURL(`${runtime.origin}/admin/posts/${id}`)
  await expect(page.getByLabel('Body', { exact: true })).toHaveValue('VERSION_THREE_BODY')

  const afterRollback = await snapshot(runtime, id)
  expect(afterRollback.versions.map(v => v.body)).toEqual(['VERSION_TWO_BODY', 'VERSION_THREE_BODY'])
  expect(afterRollback.posts[0].currentVersionId).toBe(v3.id)
  expect(await (await page.request.get(`/blog/${id}`)).text()).toContain('VERSION_THREE_BODY')

  // 未登录访客禁止访问历史与导出
  const anonymous = await browser.newContext()
  try {
    const visitor = await anonymous.newPage()
    await visitor.goto(`${runtime.origin}/admin/posts/${id}/history`)
    await expect(visitor).toHaveURL(`${runtime.origin}/login`)
    expect((await anonymous.request.get(`${runtime.origin}/admin/posts/${id}/export`)).status()).toBe(401)
  } finally {
    await anonymous.close()
  }
})

test('导入原生 Markdown、带 ID 替换确认与导出往返无损，并拦截超限文件', async ({ page, login, runtime }) => {
  await login()

  // 1. 导入无 Front Matter 的原生 Markdown（仅 H1）
  await page.goto('/admin/import')
  await page.getByLabel('Markdown file', { exact: true }).setInputFiles({
    name: 'native.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Native Markdown Title\n\nBody without front matter.\n'),
  })
  await page.getByRole('button', { name: 'Import draft', exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/posts\/[0-9a-f-]{36}$/)
  const id = new URL(page.url()).pathname.split('/').at(-1)
  assert.ok(id)

  // 2. 导出 nimora-post/v2 附件并验证往返解析
  const download = await page.request.get(`/admin/posts/${id}/export`)
  expect(download.headers()['cache-control']).toBe('private, no-store')
  expect(download.headers()['content-disposition']).toContain(`${id}.md`)
  const parsed = parseMarkdownFile(await download.text())
  assert.ok(parsed.success)
  expect(parsed.data).toMatchObject({
    id,
    title: 'Native Markdown Title',
    body: 'Body without front matter.\n',
  })

  // 3. 携带已有 ID 再次导入时要求明确确认替换
  const updatedFile = `---\nformat: nimora-post/v2\nid: ${id}\ntitle: Replaced via Import\n---\n\n# Replaced via Import\n\nNew imported body.\n`
  await page.goto('/admin/import')
  await page.getByLabel('Markdown file', { exact: true }).setInputFiles({
    name: 'replace.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from(updatedFile),
  })
  await page.getByRole('button', { name: 'Import draft', exact: true }).click()
  await expect(page.getByRole('form', { name: 'Import Markdown' }).getByRole('alert')).toContainText('already exists')
  await page.getByRole('button', { name: 'Confirm & replace existing article', exact: true }).click()
  await expect(page).toHaveURL(`${runtime.origin}/admin/posts/${id}`)
  expect((await snapshot(runtime, id)).versions.at(-1)?.body).toBe('New imported body.\n')

  // 4. 超过 5 MiB 文件被拒绝且不改动文章列表
  const before = await withStore(runtime, store => store.listPosts())
  await page.goto('/admin/import')
  await page.getByLabel('Markdown file', { exact: true }).setInputFiles({
    name: 'too-large.md',
    mimeType: 'text/markdown',
    buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 65),
  })
  await page.getByRole('button', { name: 'Import draft', exact: true }).click()
  await expect(page.getByRole('form', { name: 'Import Markdown' }).getByRole('alert')).toContainText('5 MiB limit')
  expect(await withStore(runtime, store => store.listPosts())).toEqual(before)
})

test('公开 Markdown 多语言高亮并安全渲染，不请求 WASM', async ({ page, context, runtime }, testInfo) => {
  const requests: { url: string; type: string }[] = []
  const contentTypes: string[] = []
  context.on('request', request => requests.push({ url: request.url(), type: request.resourceType() }))
  context.on('response', response => {
    const type = response.headers()['content-type']
    if (type) contentTypes.push(type)
  })
  const source =
    '## 中文标题\n\n```rust\nfn main() {}\n```\n\n```sql\nSELECT title FROM posts;\n```\n\n```bash\necho "$HOME"\n```\n\n```unknown-language\n<Widget />\n```\n\n<script>globalThis.__nimMarkdownExecuted = true</script>\n'
  const post = await withWritingStore(runtime, writer =>
    createTestPost(writer, { title: 'Multilingual article', body: source }),
  )

  await page.goto(`/blog/${post.id}`)
  await page.waitForLoadState('networkidle')

  const expectedCode = ['fn main() {}', 'SELECT title FROM posts;', 'echo "$HOME"', '<Widget />']
  expect(await page.locator('pre code').allTextContents()).toEqual(expectedCode)
  await expect(page.getByRole('main').locator('script, widget')).toHaveCount(0)
  expect(await page.evaluate(() => Object.hasOwn(globalThis, '__nimMarkdownExecuted'))).toBe(false)
  const samples = [
    { index: 0, keyword: 'fn' },
    { index: 1, keyword: 'SELECT' },
    { index: 2, keyword: 'echo' },
  ]
  for (const sample of samples) {
    const block = page.locator('pre code').nth(sample.index)
    const token = block.locator('*').filter({ hasText: new RegExp(`^${sample.keyword}$`) })
    const color = await token.evaluate(element => getComputedStyle(element).color)
    expect(color).not.toBe(await block.evaluate(element => getComputedStyle(element).color))
  }
  expect(requests.some(request => /\.wasm(?:\?|$)/i.test(request.url))).toBe(false)
  expect(contentTypes.some(type => /application\/wasm/i.test(type))).toBe(false)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: testInfo.outputPath('multilingual-public-mobile.png'), fullPage: true })
})

test('Mermaid 方案 B：缺缓存时按需懒加载兜底出图，编辑器 Push 后公开页零 Mermaid JS 分包请求', async ({
  browser,
  page,
  runtime,
}) => {
  const mermaidPost = await withWritingStore(runtime, writer =>
    createTestPost(writer, {
      title: 'Mermaid Scheme B Proof',
      body: ['## Diagram', '', '```mermaid', 'flowchart LR', '  A[Write] --> B[Publish]', '```'].join('\n'),
    }),
  )

  async function inspectPublicMermaidVisit(url: string) {
    const freshContext = await browser.newContext()
    const freshPage = await freshContext.newPage()
    const mermaidChunks: string[] = []
    const pendingChecks: Array<Promise<void>> = []

    freshPage.on('response', response => {
      if (response.request().resourceType() !== 'script') return
      const reqUrl = response.url()
      if (/mermaid/i.test(reqUrl)) {
        mermaidChunks.push(reqUrl)
        return
      }
      pendingChecks.push(
        response
          .text()
          .then(text => {
            if (/mermaidAPI|Diagram could not be rendered|suppressErrorRendering/i.test(text)) {
              mermaidChunks.push(reqUrl)
            }
          })
          .catch(() => {}),
      )
    })

    await freshPage.goto(url)
    await expect(freshPage.locator('img[alt="Mermaid diagram"]').first()).toBeVisible({ timeout: 15_000 })
    await freshPage.waitForLoadState('networkidle')
    await Promise.all(pendingChecks)
    const imgCount = await freshPage.locator('img[alt="Mermaid diagram"]').count()
    const firstSrc = await freshPage.locator('img[alt="Mermaid diagram"]').first().getAttribute('src')
    await freshContext.close()
    return { imgCount, firstSrc, mermaidChunks }
  }

  // 1. 缺缓存时公开页按需懒加载出图
  const uncachedVisit = await inspectPublicMermaidVisit(`${runtime.origin}/blog/${mermaidPost.id}`)
  expect(uncachedVisit.firstSrc).toContain('data:image/svg+xml;charset=utf-8,')
  expect(uncachedVisit.mermaidChunks.length).toBeGreaterThan(0)

  // 2. 管理员进入就地编辑，Push 后退出，公开页命中静态缓存且 0 Mermaid JS 请求
  await page.goto(runtime.origin)
  await signIn(page, runtime.origin)
  await page.goto(`${runtime.origin}/blog/${mermaidPost.id}`)
  await page.getByRole('button', { name: 'Edit inline', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Exit editing', exact: true })).toBeVisible()
  await pushPost(page)
  await page.getByRole('button', { name: 'Exit editing', exact: true }).click()
  await expect(page.locator('img[alt="Mermaid diagram"]')).toHaveCount(2)

  const cachedVisit = await inspectPublicMermaidVisit(`${runtime.origin}/blog/${mermaidPost.id}`)
  expect(cachedVisit.imgCount).toBe(2)
  expect(cachedVisit.firstSrc).toContain('data:image/svg+xml;charset=utf-8,')
  expect(cachedVisit.mermaidChunks).toEqual([])
})

test('管理员普通浏览缺缓存的 Mermaid 文章自动幂等回填 SVG，随后匿名访客零 Mermaid JS 分包直出静态图', async ({
  browser,
  page,
  runtime,
}) => {
  const uncachedPost = await withWritingStore(runtime, writer =>
    createTestPost(writer, {
      title: 'Mermaid Admin Passive Backfill',
      body: ['## Flow', '', '```mermaid', 'flowchart LR', '  Seed --> Backfill --> Static', '```'].join('\n'),
    }),
  )

  // 1. 匿名访客只读懒加载，不发 POST
  const guestBeforeCtx = await browser.newContext()
  const guestBeforePage = await guestBeforeCtx.newPage()
  const guestPostRequests: string[] = []
  guestBeforePage.on('request', req => {
    if (req.method() === 'POST') guestPostRequests.push(req.url())
  })
  await guestBeforePage.goto(`${runtime.origin}/blog/${uncachedPost.id}`)
  await expect(guestBeforePage.locator('img[alt="Mermaid diagram"]').first()).toBeVisible({ timeout: 15_000 })
  await guestBeforePage.waitForLoadState('networkidle')
  expect(guestPostRequests).toEqual([])
  await guestBeforeCtx.close()

  // 2. 管理员普通阅读自动回填 SVG
  await page.goto(runtime.origin)
  await signIn(page, runtime.origin)
  const backfillPostPromise = page.waitForResponse(
    res =>
      res.request().method() === 'POST' &&
      res.url().includes(`/blog/${uncachedPost.id}`) &&
      res.status() === 200,
    { timeout: 20_000 },
  )
  await page.goto(`${runtime.origin}/blog/${uncachedPost.id}`)
  await expect(page.locator('img[alt="Mermaid diagram"]').first()).toBeVisible({ timeout: 15_000 })
  await backfillPostPromise

  // 3. 随后匿名访客命中静态双版 SVG，0 Mermaid JS 分包
  const guestAfterCtx = await browser.newContext()
  const guestAfterPage = await guestAfterCtx.newPage()
  const mermaidChunks: string[] = []
  const pendingChecks: Array<Promise<void>> = []
  guestAfterPage.on('response', response => {
    if (response.request().resourceType() !== 'script') return
    const reqUrl = response.url()
    if (/mermaid/i.test(reqUrl)) {
      mermaidChunks.push(reqUrl)
      return
    }
    pendingChecks.push(
      response
        .text()
        .then(text => {
          if (/mermaidAPI|Diagram could not be rendered|suppressErrorRendering/i.test(text)) {
            mermaidChunks.push(reqUrl)
          }
        })
        .catch(() => {}),
    )
  })
  await guestAfterPage.goto(`${runtime.origin}/blog/${uncachedPost.id}`)
  await expect(guestAfterPage.locator('img[alt="Mermaid diagram"]')).toHaveCount(2)
  await guestAfterPage.waitForLoadState('networkidle')
  await Promise.all(pendingChecks)
  expect(mermaidChunks).toEqual([])
  await guestAfterCtx.close()

  // 确保旧版本更新后不会影响引用完整性
  await withWritingStore(runtime, writer =>
    pushTestUpdate(writer, uncachedPost, { title: uncachedPost.title, body: uncachedPost.body }),
  )
})
