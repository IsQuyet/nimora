import { type Page } from '@playwright/test'
import { recoveryCopySchema } from '../modules/posts/writing'
import { createTestDraft } from '../test/post-commands'
import { test, expect, snapshot, uploadPost, withWritingStore } from './fixtures'

async function localBody(page: Page) {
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
  return recoveryCopySchema.array().parse(records).at(-1)?.content.body ?? null
}

async function textPoint(page: Page, needle: string, offset: number) {
  return page.getByRole('textbox', { name: 'Body', exact: true }).evaluate((content, target) => {
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT)
    let node: Node | null
    while ((node = walker.nextNode())) {
      const start = node.textContent?.indexOf(target.needle) ?? -1
      if (start < 0) continue
      node.parentElement?.scrollIntoView({ block: 'center', inline: 'nearest' })
      const range = document.createRange()
      range.setStart(node, start + target.offset)
      range.setEnd(node, start + target.offset + 1)
      const bounds = range.getBoundingClientRect()
      return { x: bounds.x + bounds.width * 0.1, y: bounds.y + bounds.height * 0.5 }
    }
    throw new Error(`Visible text was not found: ${target.needle}`)
  }, { needle, offset })
}

async function caretState(page: Page) {
  return page.getByRole('textbox', { name: 'Body', exact: true }).evaluate(content => {
    const selection = window.getSelection()
    return {
      focused: content === document.activeElement,
      collapsed: selection?.isCollapsed ?? false,
      inside: Boolean(selection && content.contains(selection.anchorNode)),
      visible: content.textContent ?? '',
    }
  })
}

const clickCases = [
  { name: '加粗', source: 'Before **Bold sample** after\n\nOutside', needle: 'Bold sample', offset: 3, expected: 'Before **BolΩd sample** after\n\nOutside' },
  { name: '斜体', source: 'Before *Italic sample* after\n\nOutside', needle: 'Italic sample', offset: 3, expected: 'Before *ItaΩlic sample* after\n\nOutside' },
  { name: '删除线', source: 'Before ~~Removed sample~~ after\n\nOutside', needle: 'Removed sample', offset: 3, expected: 'Before ~~RemΩoved sample~~ after\n\nOutside' },
  { name: '行内代码', source: 'Before `codeSample` after\n\nOutside', needle: 'codeSample', offset: 4, expected: 'Before `codeΩSample` after\n\nOutside' },
  { name: '链接', source: 'Before [Link sample](https://example.com) after\n\nOutside', needle: 'Link sample', offset: 4, expected: 'Before [LinkΩ sample](https://example.com) after\n\nOutside' },
  { name: '一级标题', source: '# Top heading\n\nOutside', needle: 'Top heading', offset: 4, expected: '# Top Ωheading\n\nOutside' },
  { name: '二级标题', source: '## Heading sample\n\nOutside', needle: 'Heading sample', offset: 3, expected: '## HeaΩding sample\n\nOutside' },
  { name: '三级标题', source: '### Sub heading\n\nOutside', needle: 'Sub heading', offset: 4, expected: '### Sub Ωheading\n\nOutside' },
  { name: '引用', source: '> Quoted sample\n\nOutside', needle: 'Quoted sample', offset: 3, expected: '> QuoΩted sample\n\nOutside' },
  { name: '列表', source: '- Listed sample\n\nOutside', needle: 'Listed sample', offset: 3, expected: '- LisΩted sample\n\nOutside' },
  {
    name: '窄屏折行加粗',
    source: 'Prefix **Long wrapped bold phrase spanning multiple lines on mobile viewport** suffix\n\nOutside',
    needle: 'multiple lines',
    offset: 4,
    expected: 'Prefix **Long wrapped bold phrase spanning multΩiple lines on mobile viewport** suffix\n\nOutside',
  },
]

async function switchToVisual(page: Page) {
  await page.getByRole('group', { name: 'Workbench view', exact: true }).getByRole('button', { name: 'Visual', exact: true }).click()
  const body = page.getByRole('textbox', { name: 'Body', exact: true })
  await expect(body).toHaveClass(/\bprose\b/)
  return body
}

for (const input of [
  { name: '鼠标', touch: false, viewport: { width: 1280, height: 900 } },
  { name: '触摸', touch: true, viewport: { width: 390, height: 844 } },
]) {
  test.describe(`${input.name}编辑 Tiptap Markdown`, () => {
    test.use({ viewport: input.viewport, hasTouch: input.touch, isMobile: input.touch })

    async function pointAtText(page: Page, needle: string, offset: number) {
      const point = await textPoint(page, needle, offset)
      if (input.touch) await page.touchscreen.tap(point.x, point.y)
      else await page.mouse.click(point.x, point.y)
    }

    for (const scenario of clickCases) {
      test(`所见即所得渲染并支持点击${scenario.name}原地精确输入`, async ({ page, login, runtime }) => {
        await login()
        const draft = await withWritingStore(runtime, writer => createTestDraft(writer, { title: 'WYSIWYG click', description: '', body: scenario.source }))
        await page.goto(`/admin/posts/${draft.id}`)
        await expect(page.getByText('No unsaved changes.', { exact: true })).toBeVisible()
        const baseline = await snapshot(runtime, draft.id)
        await switchToVisual(page)

        await pointAtText(page, scenario.needle, scenario.offset)
        await expect.poll(() => caretState(page)).toMatchObject({ focused: true, collapsed: true, inside: true })
        await page.keyboard.insertText('Ω')
        await expect.poll(() => localBody(page)).toBe(scenario.expected)
        expect(await snapshot(runtime, draft.id)).toEqual(baseline)
      })
    }

    test('支持纯 Tiptap 3 渲染 $$ 公式（含转义 \\$ 并保留单 $）、Alert、注脚、块命令与复制 Markdown', async ({ page, login, runtime }) => {
      await login()
      const richMarkdown = [
        'Price $5 to $10 and inline $$E = mc^2$$.',
        '',
        '> [!NOTE]',
        '> Alert message',
        '',
        'See detail[^1].',
        '',
        '[^1]: Footnote body.',
      ].join('\n')

      const draft = await withWritingStore(runtime, writer => createTestDraft(writer, { title: 'Rich Tiptap', description: '', body: richMarkdown }))
      await page.goto(`/admin/posts/${draft.id}`)
      await expect(page.getByText('No unsaved changes.', { exact: true })).toBeVisible()

      // 默认纯源码视图展示原始 UTF-8 Markdown，切换 Preview 可 1:1 预览公式、Alert 与注脚
      await expect(page.getByRole('textbox', { name: 'Body', exact: true })).toHaveValue(richMarkdown)
      const modeGroup = page.getByRole('group', { name: 'Workbench view', exact: true })
      await modeGroup.getByRole('button', { name: 'Preview', exact: true }).click()
      await expect(page.locator('.prose .katex').first()).toBeVisible()
      await expect(page.locator('.prose .markdown-alert-note')).toContainText('Alert message')
      await expect(page.locator('.prose')).toContainText('Footnote body.')

      const visual = await switchToVisual(page)
      await expect(visual).toContainText('Price $5 to $10')
      await expect(visual.locator('[data-type="inline-math"] .katex')).toBeVisible()
      await expect(visual.locator('.markdown-alert-note')).toContainText('Alert message')
      await expect(visual.locator('[data-footnote-definition]')).toContainText('Footnote body.')

      // 使用 /task 块命令菜单插入任务清单后保存，确认纯净 Markdown 往返落库
      await visual.click()
      await visual.press('ControlOrMeta+End')
      await page.keyboard.press('Enter')
      await page.keyboard.type('/task')
      await expect(page.getByRole('listbox', { name: 'Insert Markdown block' })).toBeVisible()
      await page.getByRole('option', { name: /Task list/ }).dispatchEvent('mousedown')
      await page.keyboard.type('Verify task round-trip')

      await uploadPost(page, 'save')
      await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible()
      const saved = await snapshot(runtime, draft.id)
      expect(saved.revisions.at(-1)?.body).toContain('$$E = mc^2$$')
      expect(saved.revisions.at(-1)?.body).toContain('> [!NOTE]')
      expect(saved.revisions.at(-1)?.body).toContain('[^1]: Footnote body.')
      expect(saved.revisions.at(-1)?.body).toContain('- [ ] Verify task round-trip')
    })
  })
}

test('中文输入法（CDP Input.imeSetComposition）组合态不吞字、不误触斜杠菜单且能完整落库', async ({
  page,
  browserName,
  login,
  runtime,
}) => {
  test.skip(browserName !== 'chromium', 'CDP Input.imeSetComposition 仅在 Chromium 引擎可用')

  await login()
  const draft = await withWritingStore(runtime, writer =>
    createTestDraft(writer, { title: 'IME Composition E2E', description: '', body: '前文' }),
  )
  await page.goto(`/admin/posts/${draft.id}`)
  await expect(page.getByText('No unsaved changes.', { exact: true })).toBeVisible()

  const visual = await switchToVisual(page)
  await visual.click()
  await visual.press('ControlOrMeta+End')

  const cdp = await page.context().newCDPSession(page)
  // 模拟拼音组合态：zhong -> zhongwen -> 上屏“中文输入法”，期间不触发斜杠命令菜单也不丢字
  await cdp.send('Input.imeSetComposition', {
    text: 'zhong',
    selectionStart: 5,
    selectionEnd: 5,
  })
  await cdp.send('Input.imeSetComposition', {
    text: 'zhongwen',
    selectionStart: 8,
    selectionEnd: 8,
  })
  await expect(page.getByRole('listbox', { name: 'Insert Markdown block' })).toHaveCount(0)

  await cdp.send('Input.imeSetComposition', {
    text: '',
    selectionStart: 0,
    selectionEnd: 0,
  })
  await cdp.send('Input.insertText', { text: '中文输入法测试' })

  await expect.poll(() => localBody(page)).toBe('前文中文输入法测试')

  // 继续换行并进行第二段中文组合上屏，再保存确认持久化无损
  await page.keyboard.press('Enter')
  await cdp.send('Input.imeSetComposition', {
    text: 'erduan',
    selectionStart: 6,
    selectionEnd: 6,
  })
  await cdp.send('Input.imeSetComposition', {
    text: '',
    selectionStart: 0,
    selectionEnd: 0,
  })
  await cdp.send('Input.insertText', { text: '第二段正常提交' })
  await cdp.detach()

  await expect.poll(() => localBody(page)).toContain('第二段正常提交')
  await uploadPost(page, 'save')
  await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible()

  const saved = await snapshot(runtime, draft.id)
  expect(saved.revisions.at(-1)?.body).toContain('前文中文输入法测试')
  expect(saved.revisions.at(-1)?.body).toContain('第二段正常提交')
})
