import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { parseMarkdownFile } from '../modules/posts/server/file-format'
import { createTestDraft, publishTestDraft } from '../test/post-commands'
import { expect, signIn, test, withWritingStore } from './fixtures'

type SectionMetrics = {
  headerRect: { top: number; height: number; bottom: number }
  titleRect: { top: number; height: number }
  proseTop: number
  sidebarOverflow: boolean
  headings: Array<{ tag: string; id: string; text: string; top: number; height: number }>
  blocks: Array<{ kind: string; index: number; top: number; height: number; left: number; width: number }>
}

async function measureArticle(page: Page, mode: 'read' | 'edit'): Promise<SectionMetrics> {
  return page.evaluate(currentMode => {
    const scrollY = window.scrollY
    const absTop = (el: Element) => Math.round((el.getBoundingClientRect().top + scrollY) * 10) / 10
    const absBottom = (el: Element) => Math.round((el.getBoundingClientRect().bottom + scrollY) * 10) / 10
    const round = (n: number) => Math.round(n * 10) / 10

    const h1 = document.querySelector('h1')!
    const header = h1.closest('header')!
    const prose = document.querySelector(currentMode === 'edit' ? '.ProseMirror' : 'main.prose')!
    const aside = document.querySelector('aside')
    const sidebarOverflow = aside ? aside.scrollHeight > aside.clientHeight + 2 : false

    const headings = Array.from(prose.querySelectorAll('h2:not(.sr-only), h3:not(.sr-only)')).map(el => ({
      tag: el.tagName.toLowerCase(),
      id: el.id,
      text: (el.textContent ?? '').replace(/#$/, '').trim(),
      top: absTop(el),
      height: round(el.getBoundingClientRect().height),
    }))

    const selectors: Array<[string, string]> = [
      ['blockquote', 'blockquote'],
      ['alert', '.markdown-alert'],
      ['taskList', currentMode === 'edit' ? 'ul[data-type="taskList"]' : 'ul.contains-task-list'],
      ['table', 'table'],
      ['codeWrap', currentMode === 'edit' ? '[data-node-view-wrapper].bg-code' : 'div.bg-code'],
      ['blockMath', currentMode === 'edit' ? 'div[data-type="block-math"]' : '.katex-display'],
      ['mermaid', currentMode === 'edit' ? '[data-node-view-wrapper] figure' : 'figure[aria-label="Mermaid diagram"]'],
      ['hr', 'hr'],
      ['footnotes', currentMode === 'edit' ? '.node-footnoteDefinition' : 'section[data-footnotes]'],
    ]

    const blocks: SectionMetrics['blocks'] = []
    for (const [kind, selector] of selectors) {
      Array.from(prose.querySelectorAll(selector)).forEach((el, index) => {
        const rect = el.getBoundingClientRect()
        blocks.push({
          kind,
          index,
          top: absTop(el),
          height: round(rect.height),
          left: round(rect.left),
          width: round(rect.width),
        })
      })
    }

    return {
      headerRect: {
        top: absTop(header),
        height: round(header.getBoundingClientRect().height),
        bottom: absBottom(header),
      },
      titleRect: {
        top: absTop(h1),
        height: round(h1.getBoundingClientRect().height),
      },
      proseTop: absTop(prose),
      sidebarOverflow,
      headings,
      blocks,
    }
  }, mode)
}

test('阅读态与就地编辑态全篇逐块布局零跳动审计', async ({ page, runtime }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const raw = readFileSync(join(process.cwd(), 'content/blog/markdown-syntax-guide.md'), 'utf8')
  const parsed = parseMarkdownFile(raw)
  if (!parsed.success) throw new Error(parsed.message)
  const post = await withWritingStore(runtime, async writer => {
    const draft = await createTestDraft(writer, {
      title: parsed.data.title,
      description: parsed.data.description,
      body: parsed.data.body,
      category: parsed.data.category,
      tags: parsed.data.tags,
    })
    return publishTestDraft(writer, draft)
  })

  await page.goto(runtime.origin)
  await signIn(page, runtime.origin)
  await page.goto(`${runtime.origin}/blog/${post.id}`)
  await expect(page.locator('img[alt="Mermaid diagram"]').first()).toBeVisible({ timeout: 15_000 })
  await page.waitForTimeout(400)

  const readMetrics = await measureArticle(page, 'read')

  await page.getByRole('button', { name: 'Edit inline', exact: true }).click()
  await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.ProseMirror figure img').first()).toBeVisible({ timeout: 15_000 })
  await page.waitForTimeout(400)

  const editMetrics = await measureArticle(page, 'edit')

  // 1. 头部、主标题、正文起点与侧栏滚动容器保持零跳动
  expect(Math.abs(editMetrics.headerRect.top - readMetrics.headerRect.top)).toBeLessThanOrEqual(1)
  expect(Math.abs(editMetrics.headerRect.height - readMetrics.headerRect.height)).toBeLessThanOrEqual(1)
  expect(Math.abs(editMetrics.titleRect.top - readMetrics.titleRect.top)).toBeLessThanOrEqual(1)
  expect(Math.abs(editMetrics.proseTop - readMetrics.proseTop)).toBeLessThanOrEqual(1)
  expect(editMetrics.sidebarOverflow).toBe(false)

  // 2. 全篇全部 18 个章节（覆盖标题、段落、链接、引用、5 类提示块、列表、任务清单、表格、代码块、块级公式、Mermaid 图表、脚注、分隔线、图片等）累计纵向偏移 ≤ 2px
  expect(readMetrics.headings.length).toBeGreaterThanOrEqual(18)
  expect(editMetrics.headings.length).toBe(readMetrics.headings.length)
  for (let i = 0; i < readMetrics.headings.length; i += 1) {
    const r = readMetrics.headings[i]
    const e = editMetrics.headings[i]
    expect(e?.text, `heading[${i}]`).toBe(r.text)
    expect(Math.abs(e.top - r.top), `heading "${r.text}" cumulative dy`).toBeLessThanOrEqual(2)
  }

  // 3. 逐块校验提示卡片、任务清单、表格、块级公式、Mermaid 图表、文末脚注区与全部代码块卡片高度/坐标零偏移
  for (const kind of ['alert', 'taskList', 'table', 'blockMath', 'mermaid', 'footnotes'] as const) {
    const readBlocks = readMetrics.blocks.filter(block => block.kind === kind)
    expect(readBlocks.length, `${kind} count`).toBeGreaterThan(0)
    const tolerance = kind === 'footnotes' ? 2 : 1
    for (const rb of readBlocks) {
      const eb = editMetrics.blocks.find(block => block.kind === kind && block.index === rb.index)
      expect(eb, `${kind}[${rb.index}] in edit`).toBeDefined()
      expect(Math.abs(eb!.height - rb.height), `${kind}[${rb.index}] height`).toBeLessThanOrEqual(tolerance)
      expect(Math.abs(eb!.left - rb.left), `${kind}[${rb.index}] left`).toBeLessThanOrEqual(1)
      expect(Math.abs(eb!.width - rb.width), `${kind}[${rb.index}] width`).toBeLessThanOrEqual(1)
    }
  }

  for (let i = 0; i <= 6; i += 1) {
    const rb = readMetrics.blocks.find(block => block.kind === 'codeWrap' && block.index === i)
    const eb = editMetrics.blocks.find(block => block.kind === 'codeWrap' && block.index === i)
    expect(rb, `read codeWrap[${i}]`).toBeDefined()
    expect(eb, `edit codeWrap[${i}]`).toBeDefined()
    expect(Math.abs(eb!.height - rb!.height), `codeWrap[${i}] height`).toBeLessThanOrEqual(1)
  }

  // 4. 文章中段与页底滚屏状态下往返切换：逐帧校验无白屏闪空、吸顶目录栏 0 消失帧且滚动位零回弹
  const probeAtScrollY = async (expectedY: number, label: string) => {
    await page.evaluate(y => window.scrollTo({ top: y }), expectedY)
    await page.waitForTimeout(150)

    const startTransitionProbe = () =>
      page.evaluate(targetY => {
        const state = {
          active: true,
          frames: 0,
          blankFrames: 0,
          stickyHiddenFrames: 0,
          maxScrollDrift: 0,
        }
        ;(window as unknown as { __nimoraTransitionProbe?: typeof state }).__nimoraTransitionProbe = state
        const tick = () => {
          if (!state.active) return
          state.frames += 1
          const drift = Math.abs(window.scrollY - targetY)
          if (drift > state.maxScrollDrift) state.maxScrollDrift = drift
          const visibleProse = Array.from(document.querySelectorAll('main.prose, .ProseMirror')).find(el => {
            const style = window.getComputedStyle(el)
            return style.visibility !== 'hidden' && style.display !== 'none'
          })
          const textLen = visibleProse?.textContent?.trim().length ?? 0
          if (textLen < 40) state.blankFrames += 1
          const sticky = Array.from(document.querySelectorAll('[role="region"]')).find(el => {
            const style = window.getComputedStyle(el)
            return style.position === 'fixed' && style.visibility !== 'hidden'
          })
          if (!sticky) state.stickyHiddenFrames += 1
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }, expectedY)

    const stopTransitionProbe = () =>
      page.evaluate(() => {
        const w = window as unknown as {
          __nimoraTransitionProbe?: {
            active: boolean
            frames: number
            blankFrames: number
            stickyHiddenFrames: number
            maxScrollDrift: number
          }
        }
        const probe = w.__nimoraTransitionProbe
        if (probe) probe.active = false
        return {
          frames: probe?.frames ?? 0,
          blankFrames: probe?.blankFrames ?? -1,
          stickyHiddenFrames: probe?.stickyHiddenFrames ?? -1,
          maxScrollDrift: probe?.maxScrollDrift ?? -1,
          finalScrollY: window.scrollY,
        }
      })

    // 编辑态 → 阅读态（点击当前视口顶部吸顶栏中的退出按钮，不触发 Playwright 回滚到页顶 header）
    const stickyRegion = page.locator('[role="region"]').filter({ has: page.getByRole('button') }).first()
    await startTransitionProbe()
    await stickyRegion.getByRole('button', { name: 'Exit editing', exact: true }).click()
    await expect(page.locator('main.prose')).toBeVisible({ timeout: 10_000 })
    await page.waitForTimeout(200)
    const exitProbe = await stopTransitionProbe()
    expect(exitProbe.blankFrames, `${label} exit editing blank frames`).toBe(0)
    expect(exitProbe.stickyHiddenFrames, `${label} exit editing sticky hidden frames`).toBe(0)
    expect(exitProbe.maxScrollDrift, `${label} exit editing max scroll drift`).toBeLessThanOrEqual(2)
    expect(Math.abs(exitProbe.finalScrollY - expectedY), `${label} exit editing final scrollY`).toBeLessThanOrEqual(2)

    // 阅读态 → 就地编辑态（点击吸顶栏中的就地编辑按钮）
    await startTransitionProbe()
    await stickyRegion.getByRole('button', { name: 'Edit inline', exact: true }).click()
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 10_000 })
    await page.waitForTimeout(200)
    const enterProbe = await stopTransitionProbe()
    expect(enterProbe.blankFrames, `${label} enter inline edit blank frames`).toBe(0)
    expect(enterProbe.stickyHiddenFrames, `${label} enter inline edit sticky hidden frames`).toBe(0)
    expect(enterProbe.maxScrollDrift, `${label} enter inline edit max scroll drift`).toBeLessThanOrEqual(2)
    expect(Math.abs(enterProbe.finalScrollY - expectedY), `${label} enter inline edit final scrollY`).toBeLessThanOrEqual(2)
  }

  await probeAtScrollY(900, 'mid-article')
  const bottomScrollY = await page.evaluate(() => Math.max(0, document.documentElement.scrollHeight - window.innerHeight))
  await probeAtScrollY(bottomScrollY, 'article-bottom')
})
