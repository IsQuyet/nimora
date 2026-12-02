import assert from 'node:assert/strict'
import type { Page, Route } from '@playwright/test'
import { parseMarkdownFile } from '../modules/posts/server/file-format'
import { recoveryCopySchema } from '../modules/posts/writing'
import { createTestDraft, publishTestDraft, saveTestDraft } from '../test/post-commands'
import { test, expect, expireSession, signIn, snapshot, uploadPost, withStore, withWritingStore } from './fixtures'

async function openNewDraft(page: Page) {
  await page.goto('/admin/posts/new')
  const status = page.getByLabel('Saving status')
  await expect(status).toContainText('Ready to write.')
  await expect(page.getByRole('button', { name: 'Upload', exact: true }).first()).toBeEnabled()
}

async function fillRawMarkdownBody(page: Page, body: string) {
  const editor = page.getByRole('textbox', { name: 'Body', exact: true })
  await editor.click()
  await editor.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await editor.evaluate((el, markdown) => {
    const dt = new DataTransfer()
    dt.setData('text/plain', markdown)
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  }, body)
}

async function createDraft(page: Page, title: string, body = '# First snapshot') {
  await openNewDraft(page)
  await page.getByRole('button', { name: 'Metadata', exact: true }).click()
  await page.getByLabel('Title', { exact: true }).fill(title)
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await fillRawMarkdownBody(page, body)
  await save(page)
  await expect(page).toHaveURL(/\/admin\/posts\/[0-9a-f-]{36}$/)
  const id = new URL(page.url()).pathname.split('/').at(-1)
  assert.ok(id)
  return id
}

async function confirmed(page: Page) {
  const status = page.getByLabel('Saving status')
  await expect(status).toContainText('No unsaved changes.')
  await expect(status).toContainText('Recovery copy saved on this browser.')
}

async function localBodies(page: Page, postId: string) {
  const records = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('nim-writing-recovery')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      return await new Promise<unknown[]>((resolve, reject) => {
        const transaction = database.transaction('copies', 'readonly')
        const request = transaction.objectStore('copies').getAll()
        let result: unknown[] = []
        request.onsuccess = () => { result = request.result }
        transaction.oncomplete = () => resolve(result)
        transaction.onabort = () => reject(transaction.error)
      })
    } finally { database.close() }
  })
  return recoveryCopySchema.array().parse(records)
    .filter(copy => copy.postId === postId)
    .map(copy => copy.content.body)
}

async function expectLocalBody(page: Page, postId: string, body: string) {
  await expect.poll(() => localBodies(page, postId)).toContain(body)
}

async function save(page: Page) {
  await uploadPost(page, 'save')
  await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible()
  await confirmed(page)
}

async function publish(page: Page) {
  await uploadPost(page, 'publish')
  await expect(page.getByText('Post published.', { exact: true })).toBeVisible()
  await confirmed(page)
}

function actionRequest(route: Route, intent?: 'save' | 'publish') {
  const request = route.request()
  const body = request.postData() ?? ''
  return request.method() === 'POST' && Boolean(request.headers()['next-action'])
    && body.includes('"intent"')
    && (intent === undefined || new RegExp(`"intent"\\s*:\\s*"${intent}"`).test(body))
}

function operationId(route: Route) {
  const id = route.request().postData()?.match(/"operationId"\s*:\s*"([0-9a-f-]{36})"/i)?.[1]
  assert.ok(id, '写入请求必须携带 operationId。')
  return id
}

test('发布当前可见内容，私有修改和历史恢复不改变公开版本', async ({ page, login, runtime }, testInfo) => {
  await login()
  const id = await createDraft(page, 'History origin', '# First snapshot\n\nORIGINAL_MARKER')
  const original = (await snapshot(runtime, id)).revisions[0]
  await page.getByRole('button', { name: 'Metadata', exact: true }).click()
  await page.getByLabel('Title', { exact: true }).fill('Published visible title')
  await page.getByLabel('Description', { exact: true }).fill('Public summary')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await fillRawMarkdownBody(page, '# Public snapshot\n\nPUBLIC_MARKER')
  await publish(page)
  const live = await snapshot(runtime, id)
  expect(live.revisions).toHaveLength(2)
  expect(live.publications).toHaveLength(1)
  expect(live.revisions[1].source).toBe('publish')
  expect(live.drafts[0].revisionId).toBe(live.publications[0].revisionId)
  expect(await (await page.request.get(`/blog/${id}`)).text()).toContain('PUBLIC_MARKER')
  expect(await (await page.request.get('/')).text()).toContain('Published visible title')
  expect(await (await page.request.get('/sitemap.xml')).text()).toContain(`/blog/${id}`)

  await fillRawMarkdownBody(page, '# Private snapshot\n\nPRIVATE_MARKER')
  await save(page)
  expect((await snapshot(runtime, id)).publications).toEqual(live.publications)
  await page.goto(`/admin/posts/${id}/history?revisionId=${original.id}`)
  const historyComparison = page.getByRole('region', { name: 'Rendered version comparison' })
  await expect(historyComparison).toContainText('PUBLIC_MARKER')
  await expect(historyComparison).toContainText('ORIGINAL_MARKER')
  await expect(historyComparison).not.toContainText('PRIVATE_MARKER')
  await historyComparison.getByRole('button', { name: 'Rendered', exact: true }).click()
  await expect(historyComparison.getByRole('article', { name: 'Published version' })).toContainText('PUBLIC_MARKER')
  await expect(page.getByRole('article', { name: 'Selected revision' })).toContainText('ORIGINAL_MARKER')
  await expect(page.getByRole('article', { name: 'Selected revision' })).not.toContainText('PRIVATE_MARKER')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: testInfo.outputPath('history-mobile.png'), fullPage: true })
  await page.getByRole('button', { name: 'Restore draft', exact: true }).click()
  await expect(page).toHaveURL(`${runtime.origin}/admin/posts/${id}`)
  await expect(page.getByLabel('Body', { exact: true })).toContainText('ORIGINAL_MARKER')
  const restored = await snapshot(runtime, id)
  expect(restored.revisions).toHaveLength(4)
  expect(restored.revisions.at(-1)?.restoredFromRevisionId).toBe(original.id)
  expect(restored.publications).toEqual(live.publications)
  expect(await (await page.request.get(`/blog/${id}`)).text()).toContain('PUBLIC_MARKER')
  await page.goto(`/admin/posts/${id}/history`)
  await expect(page.getByRole('button', { name: 'Restore draft', exact: true })).toBeDisabled()
})

test('旧编辑基线拒绝覆盖，过期会话重登后原标签页仍能保存', async ({ page, context, login, runtime }) => {
  await login()
  const id = await createDraft(page, 'Concurrent post')
  const stale = await context.newPage()
  await stale.goto(`/admin/posts/${id}`)
  await expect(stale.getByLabel('Saving status')).toContainText('No unsaved changes.')
  await fillRawMarkdownBody(page, '# Current saved revision')
  await save(page)
  const before = await snapshot(runtime, id)
  await fillRawMarkdownBody(stale, '# Keep this stale input')
  await expectLocalBody(stale, id, '# Keep this stale input')
  await uploadPost(stale, 'publish')
  await expect(stale.getByRole('region', { name: 'Draft conflict' })).toBeVisible()
  await expectLocalBody(stale, id, '# Keep this stale input')
  expect(await snapshot(runtime, id)).toEqual(before)

  await expireSession(page, runtime)
  await fillRawMarkdownBody(page, '# Keep this after expiry')
  await uploadPost(page, 'save')
  await expect(page.getByRole('form', { name: 'Draft' }).getByRole('alert')).toContainText('Sign in to save or publish this draft.')
  expect(await snapshot(runtime, id)).toEqual(before)
  const signingIn = await context.newPage()
  await signIn(signingIn, runtime.origin)
  await page.getByRole('button', { name: 'Retry previous save', exact: true }).click()
  await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible()
  await confirmed(page)
  expect((await snapshot(runtime, id)).revisions.at(-1)?.body).toBe('# Keep this after expiry')
})

test('历史分页有界读取，只展示选中正文并保护访问', async ({ page, browser, login, runtime }) => {
  await login()
  const draft = await withWritingStore(runtime, async writer => {
    let current = await createTestDraft(writer, { title: 'Page 0', description: '', body: '# BODY_0' })
    const first = current.revisionId
    for (let index = 1; index < 27; index += 1) {
      current = await saveTestDraft(writer, current, { title: `Page ${index}`, description: '', body: `# BODY_${index}` })
    }
    return { id: current.id, first }
  })
  await page.goto(`/admin/posts/${draft.id}/history?revisionId=${draft.first}`)
  await expect(page.getByRole('list', { name: 'Revisions' }).locator(':scope > li')).toHaveCount(20)
  await expect(page.getByRole('article', { name: 'Selected revision' })).toContainText('BODY_0')
  await expect(page.locator('body')).not.toContainText('BODY_26')
  await page.getByRole('link', { name: 'Next page' }).click()
  await expect(page.getByRole('list', { name: 'Revisions' }).locator(':scope > li')).toHaveCount(7)
  await expect(page.getByRole('article', { name: 'Selected revision' })).toContainText('BODY_0')
  expect((await page.request.get(`/admin/posts/${draft.id}/history?page=0`)).status()).toBe(404)
  const other = await withWritingStore(runtime, writer => createTestDraft(writer, { title: 'Other', description: '', body: '# Other' }))
  expect((await page.request.get(`/admin/posts/${draft.id}/history?revisionId=${other.revisionId}`)).status()).toBe(404)
  const anonymous = await browser.newContext()
  try {
    const visitor = await anonymous.newPage()
    await visitor.goto(`${runtime.origin}/admin/posts/${draft.id}/history`)
    await expect(visitor).toHaveURL(`${runtime.origin}/admin/login`)
    expect((await anonymous.request.get(`${runtime.origin}/admin/posts/${draft.id}/export`)).status()).toBe(401)
  } finally {
    await anonymous.close()
  }
})

test('文件 ID 决定草稿目标，下载保留 UTF-8 原文且不改变公开版本', async ({ page, login, runtime }, testInfo) => {
  await login()
  const draft = await withWritingStore(runtime, async writer => {
    const created = await createTestDraft(writer, { title: 'Original public', description: '', body: '# Original public body' })
    await publishTestDraft(writer, created)
    return created
  })
  const live = (await snapshot(runtime, draft.id)).publications
  const body = '    first-line code\r\n\r\n# 导入正文\r\n\r\n'
  const file = `---\nid: ${draft.id}\ntitle: Imported title\n---\n${body}`
  await page.goto('/admin/import')
  await page.getByLabel('Markdown file', { exact: true }).setInputFiles({ name: 'not-the-id.md', mimeType: 'text/markdown', buffer: Buffer.from(file) })
  await page.getByRole('button', { name: 'Import draft', exact: true }).click()
  await expect(page).toHaveURL(`${runtime.origin}/admin/posts/${draft.id}`)
  expect((await snapshot(runtime, draft.id)).revisions.at(-1)?.body).toBe(body)
  expect((await snapshot(runtime, draft.id)).revisions.at(-1)?.source).toBe('import')
  expect((await snapshot(runtime, draft.id)).publications).toEqual(live)
  const download = await page.request.get(`/admin/posts/${draft.id}/export`)
  expect(download.headers()['cache-control']).toBe('private, no-store')
  expect(download.headers()['content-disposition']).toContain(`${draft.id}.md`)
  const parsed = parseMarkdownFile(await download.text())
  assert.ok(parsed.success)
  expect(parsed.data).toEqual({
    id: draft.id,
    title: 'Imported title',
    description: '',
    body,
    category: '',
    tags: [],
    coverImage: '',
    customPublishedAt: null,
  })
  const published = parseMarkdownFile(await (await page.request.get(`/admin/posts/${draft.id}/export?stage=published`)).text())
  assert.ok(published.success)
  expect(published.data.body).toBe('# Original public body')
  const before = await snapshot(runtime, draft.id)
  await page.goto('/admin/import')
  await page.getByLabel('Markdown file', { exact: true }).setInputFiles({ name: 'renamed.md', mimeType: 'text/markdown', buffer: Buffer.from(file) })
  await page.getByRole('button', { name: 'Import draft', exact: true }).click()
  await expect(page).toHaveURL(`${runtime.origin}/admin/posts/${draft.id}`)
  expect(await snapshot(runtime, draft.id)).toEqual(before)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/admin/import')
  await page.screenshot({ path: testInfo.outputPath('import-mobile.png'), fullPage: true })
})

test('大于默认 HTTP 上限的合法文件能导入，超文件限额会保留选择并拒绝写入', async ({ page, login, runtime }) => {
  await login()
  const body = 'large line\n'.repeat(110_000)
  await page.goto('/admin/import')
  await page.getByLabel('Markdown file', { exact: true }).setInputFiles({ name: 'large.md', mimeType: 'text/markdown', buffer: Buffer.from(`---\ntitle: Large file\n---\n${body}`) })
  await page.getByRole('button', { name: 'Import draft', exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/posts\/[0-9a-f-]{36}$/)
  const id = new URL(page.url()).pathname.split('/').at(-1)
  assert.ok(id)
  expect((await snapshot(runtime, id)).revisions[0].body).toBe(body)
  const before = await withStore(runtime, store => store.listPosts())
  await page.goto('/admin/import')
  await page.getByLabel('Markdown file', { exact: true }).setInputFiles({ name: 'too-large.md', mimeType: 'text/markdown', buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 65) })
  await page.getByRole('button', { name: 'Import draft', exact: true }).click()
  await expect(page.getByRole('form', { name: 'Import Markdown' }).getByRole('alert')).toContainText('5 MiB limit')
  expect(await withStore(runtime, store => store.listPosts())).toEqual(before)
  expect(await page.getByLabel('Markdown file', { exact: true }).evaluate(input => {
    if (!(input instanceof HTMLInputElement)) throw new Error('Expected a file input')
    return input.files?.[0]?.name
  })).toBe('too-large.md')
})

test('提交丢响应以原回执重试，保存发布断网与远端变化均保留本地输入', async ({ page, context, login, runtime }) => {
  await login()
  await openNewDraft(page)
  await page.getByRole('button', { name: 'Metadata', exact: true }).click()
  await page.getByLabel('Title', { exact: true }).fill('Lost response creation')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await fillRawMarkdownBody(page, '# Keep after response loss')
  const committedResponse = Promise.withResolvers<void>()
  const dropResponse = Promise.withResolvers<void>()
  const creationOperations: string[] = []
  let drop = true
  await page.route(`${runtime.origin}/**`, async route => {
    if (!actionRequest(route, 'save')) {
      await route.continue()
      return
    }
    creationOperations.push(operationId(route))
    if (drop) {
      drop = false
      const response = await route.fetch()
      await response.body()
      committedResponse.resolve()
      await dropResponse.promise
      await route.abort('failed')
    } else await route.continue()
  })
  const continuedBody = '# Keep typing while creation is pending'
  try {
    await uploadPost(page, 'save')
    await committedResponse.promise
    await expect(page.getByLabel('Body', { exact: true })).toBeEditable()
    await fillRawMarkdownBody(page, continuedBody)
  } finally {
    dropResponse.resolve()
  }
  await expect(page.getByLabel('Saving status')).toContainText('The previous operation is not confirmed. Your input is preserved.')
  const created = await withStore(runtime, async store => (await store.listPosts()).filter(post => post.title === 'Lost response creation'))
  expect(created).toHaveLength(1)
  await expectLocalBody(page, created[0].id, continuedBody)
  const before = await snapshot(runtime, created[0].id)
  expect(before.posts).toHaveLength(1)
  expect(before.revisions).toHaveLength(1)
  expect(before.revisions[0].body).toBe('# Keep after response loss')
  expect(before.receipts.filter(receipt => receipt.operationId === creationOperations[0])).toHaveLength(1)

  await page.getByRole('button', { name: 'Check previous operation', exact: true }).click()
  await expect(page).toHaveURL(`${runtime.origin}/admin/posts/${created[0].id}`)
  await expect(page.getByLabel('Saving status')).toContainText('Unsaved changes. Not saved to the server.')
  await expectLocalBody(page, created[0].id, continuedBody)
  expect(creationOperations).toEqual([creationOperations[0]])
  expect(await snapshot(runtime, created[0].id)).toEqual(before)
  await page.unrouteAll({ behavior: 'wait' })
  await save(page)
  expect((await snapshot(runtime, created[0].id)).revisions.at(-1)?.body).toBe(continuedBody)

  for (const intent of ['save', 'publish'] as const) {
    let fail = true
    const rejected = Promise.withResolvers<Awaited<ReturnType<typeof snapshot>>>()
    const operations: string[] = []
    const body = `# Kept during ${intent} outage`
    await page.route(`${runtime.origin}/**`, async route => {
      if (!actionRequest(route, intent)) {
        await route.continue()
        return
      }
      operations.push(operationId(route))
      if (fail) {
        fail = false
        rejected.resolve(await snapshot(runtime, created[0].id))
        await route.abort('internetdisconnected')
      } else await route.continue()
    })
    await fillRawMarkdownBody(page, body)
    await uploadPost(page, intent)
    await expect(page.getByLabel('Saving status')).toContainText('The previous operation is not confirmed. Your input is preserved.')
    await expectLocalBody(page, created[0].id, body)
    const beforeAttempt = await rejected.promise
    expect(await snapshot(runtime, created[0].id)).toEqual(beforeAttempt)
    await page.getByRole('button', { name: intent === 'save' ? 'Retry previous save' : 'Retry previous publish', exact: true }).click()
    await expect(page.getByText(intent === 'save' ? 'Draft saved.' : 'Post published.', { exact: true })).toBeVisible()
    await confirmed(page)
    const accepted = await snapshot(runtime, created[0].id)
    expect(operations).toEqual([operations[0], operations[0]])
    expect(accepted.revisions).toHaveLength(beforeAttempt.revisions.length + 1)
    expect(accepted.revisions.at(-1)?.body).toBe(body)
    expect(accepted.publications).toHaveLength(beforeAttempt.publications.length + (intent === 'publish' ? 1 : 0))
    expect(accepted.receipts.filter(receipt => receipt.operationId === operations[0])).toHaveLength(1)
    await page.unrouteAll({ behavior: 'wait' })
  }

  await openNewDraft(page)
  await page.getByRole('button', { name: 'Metadata', exact: true }).click()
  await page.getByLabel('Title', { exact: true }).fill('Changed response creation')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await fillRawMarkdownBody(page, '# Actually committed first text')
  const changedOperations: string[] = []
  drop = true
  await page.route(`${runtime.origin}/**`, async route => {
    if (!actionRequest(route, 'save')) {
      await route.continue()
      return
    }
    changedOperations.push(operationId(route))
    if (drop) {
      drop = false
      const response = await route.fetch()
      await response.body()
      await route.abort('failed')
    } else await route.continue()
  })
  await uploadPost(page, 'save')
  await expect(page.getByLabel('Saving status')).toContainText('The previous operation is not confirmed. Your input is preserved.')
  const changed = await withStore(runtime, async store => (await store.listPosts()).filter(post => post.title === 'Changed response creation'))
  expect(changed).toHaveLength(1)
  expect((await snapshot(runtime, changed[0].id)).revisions).toHaveLength(1)
  const localBody = '# Keep these different local edits'
  const remoteBody = '# Remote import after response loss'
  await fillRawMarkdownBody(page, localBody)
  await withStore(runtime, store => store.importDraft({
    id: changed[0].id, title: 'Changed response creation', description: 'Imported remotely', body: remoteBody,
  }))
  const imported = await snapshot(runtime, changed[0].id)
  expect(imported.revisions).toHaveLength(2)
  expect(imported.revisions.at(-1)?.source).toBe('import')
  await page.getByRole('button', { name: 'Check previous operation', exact: true }).click()
  await expect(page).toHaveURL(`${runtime.origin}/admin/posts/${changed[0].id}`)
  const conflict = page.getByRole('region', { name: 'Draft conflict' })
  await expect(conflict).toBeVisible()
  await conflict.getByText('Review server text', { exact: true }).click()
  await expect(conflict).toContainText(remoteBody)
  await expectLocalBody(page, changed[0].id, localBody)
  expect(changedOperations).toEqual([changedOperations[0]])
  expect(await snapshot(runtime, changed[0].id)).toEqual(imported)
  const [review] = await Promise.all([
    context.waitForEvent('page'),
    conflict.getByRole('link', { name: 'Review server draft in a new tab', exact: true }).click(),
  ])
  const reviewStatus = review.getByLabel('Saving status')
  await expect(reviewStatus).toContainText('No unsaved changes.')
  await expect(review.getByLabel('Body', { exact: true })).toContainText('Remote import after response loss')
  await expectLocalBody(page, changed[0].id, localBody)
  expect(await withStore(runtime, async store => (await store.listPosts()).filter(post => post.title === 'Changed response creation'))).toHaveLength(1)
  expect(await snapshot(runtime, changed[0].id)).toEqual(imported)
  await page.unrouteAll({ behavior: 'wait' })
})

test('公开 Markdown 多语言高亮并安全渲染，不请求 WASM', async ({ page, context, login }, testInfo) => {
  const requests: { url: string; type: string }[] = []
  const contentTypes: string[] = []
  context.on('request', request => requests.push({ url: request.url(), type: request.resourceType() }))
  context.on('response', response => {
    const type = response.headers()['content-type']
    if (type) contentTypes.push(type)
  })
  await login()
  const source = '# 中文标题\n\n```rust\nfn main() {}\n```\n\n```sql\nSELECT title FROM posts;\n```\n\n```bash\necho "$HOME"\n```\n\n```unknown-language\n<Widget />\n```\n\n<script>globalThis.__nimMarkdownExecuted = true</script>\n'
  const id = await createDraft(page, 'Multilingual article', source)
  await publish(page)
  const publicPage = await context.newPage()
  await publicPage.goto(`/blog/${id}`)
  await publicPage.waitForLoadState('networkidle')

  const expectedCode = ['fn main() {}', 'SELECT title FROM posts;', 'echo "$HOME"', '<Widget />']
  expect(await publicPage.locator('pre code').allTextContents()).toEqual(expectedCode)
  await expect(publicPage.locator('.prose script, .prose widget')).toHaveCount(0)
  expect(await publicPage.evaluate(() => Object.hasOwn(globalThis, '__nimMarkdownExecuted'))).toBe(false)
  const samples = [{ index: 0, keyword: 'fn' }, { index: 1, keyword: 'SELECT' }, { index: 2, keyword: 'echo' }]
  for (const sample of samples) {
    const block = publicPage.locator('pre code').nth(sample.index)
    const token = block.locator('span[style]').filter({ hasText: new RegExp(`^${sample.keyword}$`) })
    const color = await token.evaluate(element => getComputedStyle(element).color)
    expect(color).not.toBe(await block.evaluate(element => getComputedStyle(element).color))
  }
  expect(requests.some(request => /\.wasm(?:\?|$)/i.test(request.url))).toBe(false)
  expect(contentTypes.some(type => /application\/wasm/i.test(type))).toBe(false)
  await publicPage.setViewportSize({ width: 390, height: 844 })
  await publicPage.screenshot({ path: testInfo.outputPath('multilingual-public-mobile.png'), fullPage: true })
})

test('Mermaid 方案 B：缺缓存时按需懒加载兜底出图，编辑器发布并立即退出稳定落库后公开页零 Mermaid JS 分包请求', async ({
  browser,
  page,
  runtime,
}) => {
  const mermaidPost = await withWritingStore(runtime, async writer => {
    const draft = await createTestDraft(writer, {
      title: 'Mermaid Scheme B Proof',
      description: 'Verify lazy fallback and zero-JS static cache.',
      body: ['## Diagram', '', '```mermaid', 'flowchart LR', '  A[Write] --> B[Publish]', '```'].join('\n'),
    })
    return publishTestDraft(writer, draft)
  })

  async function inspectPublicMermaidVisit(url: string) {
    const freshContext = await browser.newContext()
    const freshPage = await freshContext.newPage()
    const scriptUrls: string[] = []
    const mermaidChunks: string[] = []
    const pendingChecks: Array<Promise<void>> = []

    freshPage.on('response', response => {
      if (response.request().resourceType() !== 'script') return
      const reqUrl = response.url()
      scriptUrls.push(reqUrl)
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
    return { imgCount, firstSrc, scriptUrls, mermaidChunks }
  }

  // 1. 刚通过服务端 Seed/写入、尚未进编辑器保存的文章（post_mermaid_svgs 为空）：公开页按需懒加载渲染出图
  const uncachedVisit = await inspectPublicMermaidVisit(`${runtime.origin}/blog/${mermaidPost.id}`)
  expect(uncachedVisit.firstSrc).toContain('data:image/svg+xml;charset=utf-8,')
  expect(uncachedVisit.mermaidChunks.length).toBeGreaterThan(0)

  // 2. 管理员进入就地编辑，点发布后立刻点「退出编辑」：预渲染 SVG 落库不得被卸载掐断，且返回阅读态立即可见静态双版图
  await page.goto(runtime.origin)
  await signIn(page, runtime.origin)
  await page.goto(`${runtime.origin}/blog/${mermaidPost.id}`)
  await page.getByRole('button', { name: 'Edit inline', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Exit editing', exact: true })).toBeVisible()
  await uploadPost(page, 'publish')
  await expect(page.getByText('Post published.', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Exit editing', exact: true }).click()
  await expect(page.locator('img[alt="Mermaid diagram"]')).toHaveCount(2)

  // 3. 全新访客浏览器上下文访问已命中 post_mermaid_svgs 缓存的文章：直接呈现双主题静态图且 0 Mermaid JS 分包请求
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
  const uncachedPost = await withWritingStore(runtime, async writer => {
    const draft = await createTestDraft(writer, {
      title: 'Mermaid Admin Passive Backfill',
      description: 'Verify passive admin read backfill and guest zero-JS static render.',
      body: ['## Flow', '', '```mermaid', 'flowchart LR', '  Seed --> Backfill --> Static', '```'].join('\n'),
    })
    return publishTestDraft(writer, draft)
  })

  // 1. 匿名访客首次访问缺缓存文章：纯只读懒加载渲染，绝不发送任何 POST 写请求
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

  // 2. 管理员以普通阅读态访问（不点就地编辑、不进后台）：触发受 withAdmin 鉴权的自动幂等回填落库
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

  // 3. 随后全新匿名访客访问同一文章：直接命中静态 SVG 缓存（2 个双主题 <img>）且 0 个 Mermaid JS 分包请求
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
})
