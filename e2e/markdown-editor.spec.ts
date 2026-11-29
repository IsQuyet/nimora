import { type Page } from '@playwright/test'
import { recoveryCopySchema } from '../modules/posts/writing'
import { createTestDraft } from '../test/post-commands'
import { test, expect, snapshot, withWritingStore } from './fixtures'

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
  { name: '标题', source: '## Heading sample\n\nOutside', needle: 'Heading sample', offset: 3, expected: '## HeaΩding sample\n\nOutside' },
  { name: '引用', source: '> Quoted sample\n\nOutside', needle: 'Quoted sample', offset: 3, expected: '> QuoΩted sample\n\nOutside' },
  { name: '列表', source: '- Listed sample\n\nOutside', needle: 'Listed sample', offset: 3, expected: '- LisΩted sample\n\nOutside' },
]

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
        const body = page.getByRole('textbox', { name: 'Body', exact: true })
        await expect(body).toHaveClass(/\bprose\b/)

        await pointAtText(page, scenario.needle, scenario.offset)
        await expect.poll(() => caretState(page)).toMatchObject({ focused: true, collapsed: true, inside: true })
        await page.keyboard.insertText('Ω')
        await expect.poll(() => localBody(page)).toBe(scenario.expected)
        expect(await snapshot(runtime, draft.id)).toEqual(baseline)
      })
    }

    test('支持 Visual 与 Source 切换、$$ 公式（保留单 $）、Alert 与注脚双向同步', async ({ page, login, runtime }) => {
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

      const visual = page.getByRole('textbox', { name: 'Body', exact: true })
      await expect(visual).toContainText('Price $5 to $10')
      await expect(visual.locator('[data-type="inline-math"] .katex')).toBeVisible()
      await expect(visual.locator('.markdown-alert-note')).toContainText('Alert message')
      await expect(visual.locator('[data-footnote-definition]')).toContainText('Footnote body.')

      // 切换 Source 模式应看到纯净原始 Markdown
      await page.getByRole('button', { name: 'Source', exact: true }).click()
      const sourceBox = page.getByRole('textbox', { name: 'Body', exact: true })
      await expect(sourceBox).toContainText('$$E = mc^2$$')
      await expect(sourceBox).toContainText('> [!NOTE]')
      await expect(sourceBox).toContainText('[^1]: Footnote body.')

      // 切回 Visual 并使用 /task 块命令菜单插入任务清单后保存
      await page.getByRole('button', { name: 'Visual', exact: true }).click()
      await visual.click()
      await visual.press('ControlOrMeta+End')
      await page.keyboard.press('Enter')
      await page.keyboard.type('/task')
      await expect(page.getByRole('listbox', { name: 'Insert Markdown block' })).toBeVisible()
      await page.getByRole('option', { name: /Task list/ }).dispatchEvent('mousedown')
      await page.keyboard.type('Verify task round-trip')

      await page.getByRole('button', { name: 'Save draft', exact: true }).click()
      await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible()
      const saved = await snapshot(runtime, draft.id)
      expect(saved.revisions.at(-1)?.body).toContain('- [ ] Verify task round-trip')
    })
  })
}
