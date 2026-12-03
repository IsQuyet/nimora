import { createRef } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { toast } from 'sonner'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import {
  findFirstDisallowedImageSrc,
  MarkdownEditor,
  type MarkdownEditorHandle,
} from './editor'

beforeAll(() => {
  if (typeof Range !== 'undefined') {
    Range.prototype.getClientRects ??= () =>
      ({
        length: 0,
        item: () => null,
        [Symbol.iterator]: function* () {},
      }) as unknown as DOMRectList
    Range.prototype.getBoundingClientRect ??= () =>
      ({
        top: 0,
        left: 0,
        bottom: 0,
        right: 0,
        width: 0,
        height: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
  }
})

async function visualTextbox() {
  return screen.findByRole<HTMLDivElement>('textbox', { name: 'Body' })
}

describe('Markdown Tiptap WYSIWYG 编辑器', () => {
  it('直接用 .prose 所见即所得渲染标题、格式、任务列表、公式（忽略单 $）、Alert 与注脚', async () => {
    const onChange = vi.fn()
    const source = [
      '# Title',
      '',
      '**bold** and *italic* ~~removed~~ with `code` and [link](https://example.test).',
      '',
      'Price $5 to $10 and inline $$E = mc^2$$.',
      '',
      '- [x] complete',
      '- [ ] continue',
      '',
      '> [!NOTE]',
      '> Callout body',
      '',
      'Reference[^note1].',
      '',
      '[^note1]: Footnote detail.',
    ].join('\n')

    render(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor id="body" labelId="body-label" value={source} onChange={onChange} />
      </>,
    )

    const dom = await visualTextbox()
    await waitFor(() => {
      expect(dom.querySelector('h1')?.textContent).toContain('Title')
    })

    expect(dom.className).toContain('prose')
    expect(dom.className).toContain('prose-h2:text-xl')
    expect(dom.className).toContain('prose-h3:text-lg')
    expect(dom.querySelector('strong')?.textContent).toBe('bold')
    expect(dom.querySelector('em')?.textContent).toBe('italic')
    expect(dom.querySelector('s')?.textContent).toBe('removed')
    expect(dom.querySelector('code')?.textContent).toBe('code')
    expect(dom.querySelector('a')?.getAttribute('href')).toBe('https://example.test')
    expect(dom.textContent).toContain('Price $5 to $10')
    expect(dom.querySelector('[data-type="inline-math"] .katex')).not.toBeNull()
    expect(dom.querySelectorAll('li[data-type="taskItem"] input[type="checkbox"]')).toHaveLength(2)
    expect(dom.querySelector('.markdown-alert-note')?.textContent).toContain('Callout body')
    expect(dom.querySelector('sup[data-footnote-ref]')?.textContent).toContain('[1]')
    expect(dom.querySelector('sup[data-footnote-ref]')?.getAttribute('data-identifier')).toBe('note1')
    expect(dom.querySelector('[data-footnote-definition]')?.textContent).toContain('Footnote detail.')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('含表格或代码块的初始文档挂载后不产生虚假未保存回调', async () => {
    const onChange = vi.fn()
    const tableSource = '# Published body\n\n| Name | Value |\n| --- | --- |\n| Old | 1 |'
    render(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor id="body" labelId="body-label" value={tableSource} onChange={onChange} />
      </>,
    )

    const dom = await visualTextbox()
    await waitFor(() => expect(dom.querySelector('table')).not.toBeNull())
    expect(onChange).not.toHaveBeenCalled()
  })

  it('保留代码块围栏 meta、支持行内公式转义 \\$，且彻底移除 Source 切换按钮', async () => {
    const onChange = vi.fn()
    const initial = [
      'Price $$price = \\$5$$ today.',
      '',
      '```ts title="auth.ts" {1,3}',
      'export const ok = true',
      '```',
    ].join('\n')
    render(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor id="body" labelId="body-label" value={initial} onChange={onChange} />
      </>,
    )

    const visual = await visualTextbox()
    await waitFor(() => expect(visual.querySelector('[data-type="inline-math"]')).not.toBeNull())
    expect(screen.queryByRole('button', { name: 'Source' })).toBeNull()
    const metaInput = screen.getByLabelText('Code fence meta') as HTMLInputElement
    expect(metaInput.value).toBe('title="auth.ts" {1,3}')

    fireEvent.change(metaInput, { target: { value: 'title="next.ts" {2}' } })
    await waitFor(() => {
      const latest = onChange.mock.calls.at(-1)?.[0] as string | undefined
      expect(latest).toContain('```ts title="next.ts" {2}')
      expect(latest).toContain('$$price = \\$5$$')
    })
  })

  it('导入或粘贴相对路径图片时通过 Toast 显式提示拦截，粘贴带格式 Markdown 文本自动富文本化', async () => {
    const warnSpy = vi.spyOn(toast, 'warning').mockImplementation(() => '')
    const onChange = vi.fn()
    render(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor id="body" labelId="body-label" value="![local](./local.png)" onChange={onChange} />
      </>,
    )

    const visual = await visualTextbox()
    await waitFor(() =>
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('./local.png'), expect.anything()),
    )
    warnSpy.mockRestore()

    const pasteData = {
      files: [] as File[],
      getData: (type: string) =>
        type === 'text/plain' ? '## Pasted heading\n\nWith **bold** text.' : '',
    }
    fireEvent.paste(visual, { clipboardData: pasteData })
    await waitFor(() => {
      expect(visual.querySelector('h2')?.textContent).toContain('Pasted heading')
      expect(visual.querySelector('strong')?.textContent).toBe('bold')
    })
  })

  it('外部恢复或切换服务器文本时更新正文且不触发新的 onChange', async () => {
    const onChange = vi.fn()
    const renderResult = render(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor id="body" labelId="body-label" value="Initial" onChange={onChange} />
      </>,
    )

    const dom = await visualTextbox()
    await waitFor(() => expect(dom.textContent).toContain('Initial'))
    expect(onChange).not.toHaveBeenCalled()

    await act(async () =>
      renderResult.rerender(
        <>
          <label id="body-label">Body</label>
          <MarkdownEditor id="body" labelId="body-label" value="Recovered **server** text" onChange={onChange} />
        </>,
      ),
    )

    await waitFor(() => expect(dom.querySelector('strong')?.textContent).toBe('server'))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('准备异步图片插入并在完成时落盘，外部重置或释放后旧插入点失效', async () => {
    const onChange = vi.fn()
    const editorRef = createRef<MarkdownEditorHandle>()
    const renderUi = (val: string) => (
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor ref={editorRef} id="body" labelId="body-label" value={val} onChange={onChange} />
      </>
    )

    const mounted = render(renderUi('Before after'))
    const dom = await visualTextbox()
    await waitFor(() => expect(dom.textContent).toContain('Before after'))

    const mediaId = '264efa5a-5f48-4f4d-bbc3-56021a5f6342'
    let insertion = null as ReturnType<MarkdownEditorHandle['prepareImageInsertion']>
    act(() => {
      insertion = editorRef.current?.prepareImageInsertion() ?? null
    })
    expect(insertion).not.toBeNull()

    await act(async () => {
      expect(insertion?.insert(`![photo](/media/${mediaId})`)).toBe(true)
    })
    await waitFor(() => expect(dom.querySelector(`img[src="/media/${mediaId}"]`)).not.toBeNull())
    expect(insertion?.insert('duplicate')).toBe(false)

    const staleInsertion = editorRef.current?.prepareImageInsertion()
    await act(async () => mounted.rerender(renderUi('Restored document')))
    expect(staleInsertion?.insert(`![late](/media/${mediaId})`)).toBe(false)

    const released = editorRef.current?.prepareImageInsertion()
    released?.release()
    expect(released?.insert(`![released](/media/${mediaId})`)).toBe(false)

    const pendingBeforeUnmount = editorRef.current?.prepareImageInsertion()
    mounted.unmount()
    expect(pendingBeforeUnmount?.insert('late image')).toBe(false)
  })

  it('仅渲染本站 /media 或 http(s) 安全图片，拦截相对路径与 javascript: 协议', async () => {
    const id = '264efa5a-5f48-4f4d-bbc3-56021a5f6342'
    const source = `![Architecture](/media/${id})\n\n![Relative](image.png)\n\n![Unsafe](javascript:alert(1))`

    render(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor id="body" labelId="body-label" value={source} onChange={() => {}} />
      </>,
    )

    const dom = await visualTextbox()
    await waitFor(() => expect(dom.querySelector(`img[src="/media/${id}"]`)).not.toBeNull())
    expect(dom.querySelectorAll('img')).toHaveLength(1)
    expect(dom.querySelector('img[src="image.png"]')).toBeNull()
    expect(dom.querySelector('img[src^="javascript:"]')).toBeNull()
  })

  it('支持 + 插入块菜单添加任务清单与注脚，以及粘贴图片回调', async () => {
    const onChange = vi.fn()
    const onImageFiles = vi.fn()
    render(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor
          id="body"
          labelId="body-label"
          value="Hello"
          onChange={onChange}
          onImageFiles={onImageFiles}
        />
      </>,
    )

    const dom = await visualTextbox()
    await waitFor(() => expect(dom.textContent).toContain('Hello'))

    fireEvent.click(screen.getByRole('button', { name: 'Insert' }))
    expect(screen.getByRole('listbox', { name: 'Insert Markdown block' })).toBeDefined()
    fireEvent.mouseDown(screen.getByRole('option', { name: /Task list/ }))

    await waitFor(() => {
      expect(onChange).toHaveBeenCalled()
      const last = onChange.mock.calls.at(-1)?.[0] as string
      expect(last).toContain('- [ ]')
    })

    const imgFile = new File(['png'], 'paste.png', { type: 'image/png' })
    fireEvent.paste(dom, {
      clipboardData: {
        files: [imgFile],
        getData: () => '',
      },
    })
    expect(onImageFiles).toHaveBeenCalledWith([imgFile])
  })

  it('点击滚动后位于页面任意高度的插入块按钮时，菜单使用视口坐标紧贴按钮展开', async () => {
    const editorRef = createRef<MarkdownEditorHandle>()
    render(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor
          ref={editorRef}
          id="body"
          labelId="body-label"
          variant="inline"
          chromeless
          value="Scrolled body"
          onChange={() => {}}
        />
      </>,
    )

    await visualTextbox()
    const anchor = document.createElement('button')
    anchor.getBoundingClientRect = () =>
      ({
        top: 420,
        bottom: 452,
        left: 120,
        right: 152,
        width: 32,
        height: 32,
        x: 120,
        y: 420,
        toJSON: () => ({}),
      }) as DOMRect

    act(() => editorRef.current?.toggleInsertMenu(anchor))
    const listbox = await screen.findByRole('listbox', { name: 'Insert Markdown block' })
    expect(listbox.className).toContain('fixed')
    expect(listbox.style.top).toBe('458px')
    expect(listbox.style.left).toBe('120px')
  })

  it('无框 chromeless 模式隐藏独立横栏并通过 ref 唤起插图与块命令菜单', async () => {
    const onRequestImage = vi.fn()
    const editorRef = createRef<MarkdownEditorHandle>()
    render(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor
          ref={editorRef}
          id="body"
          labelId="body-label"
          variant="inline"
          chromeless
          value="Start"
          onChange={() => {}}
          onRequestImage={onRequestImage}
        />
      </>,
    )

    await visualTextbox()
    expect(screen.queryByRole('toolbar', { name: 'Markdown formatting' })).toBeNull()

    act(() => editorRef.current?.toggleInsertMenu())
    const listbox = await screen.findByRole('listbox', { name: 'Insert Markdown block' })
    expect(listbox).toBeDefined()
    fireEvent.mouseDown(screen.getByRole('option', { name: /Image/ }))
    expect(onRequestImage).toHaveBeenCalledTimes(1)
  })

  it('为所见即所得正文中的二级与三级标题挂载与目录一致的锚点 id', async () => {
    const source = [
      '## 第一节',
      '',
      '### 子标题',
      '',
      '## 第一节',
    ].join('\n')

    render(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor id="body" labelId="body-label" value={source} onChange={() => {}} />
      </>,
    )

    const dom = await visualTextbox()
    await waitFor(() => {
      const h2s = Array.from(dom.querySelectorAll('h2'))
      expect(h2s).toHaveLength(2)
      expect(h2s.map(node => node.id)).toEqual(['第一节', '第一节-1'])
      expect(dom.querySelector('h3')?.id).toBe('子标题')
    })
  })

  it('默认开启差异边栏标记，并支持通过 showDiffGutter={false} 关闭', async () => {
    const baseline = ['# Title', '', 'Keep line', '', 'Removed line', '', 'Keep anchor', '', 'The quick brown fox'].join('\n')
    const edited = ['# Title', '', 'Keep line', '', 'Keep anchor', '', 'The quick red fox', '', 'Added block'].join('\n')

    const { rerender, container } = render(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor
          id="body"
          labelId="body-label"
          value={edited}
          diffBaseline={baseline}
          onChange={() => {}}
        />
      </>,
    )

    const dom = await visualTextbox()
    await waitFor(() => {
      expect(dom.querySelector('[data-diff-gutter="modify"]')?.textContent).toContain('The quick red fox')
      expect(dom.querySelector('[data-diff-gutter="add"]')?.textContent).toContain('Added block')
      expect(dom.querySelector('[data-diff-gutter="delete"]')).not.toBeNull()
    })

    // 关闭开关后不再渲染差异标记
    rerender(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor
          id="body"
          labelId="body-label"
          value={edited}
          diffBaseline={baseline}
          showDiffGutter={false}
          onChange={() => {}}
        />
      </>,
    )

    await waitFor(() => {
      expect(container.querySelectorAll('[data-diff-gutter], [data-diff-delete]')).toHaveLength(0)
    })
  })

  it('表格操作栏通过浮动 BubbleMenu 贴近表格显现，不占用正文上方静态流空间', async () => {
    const editorRef = createRef<MarkdownEditorHandle>()
    const source = ['Intro paragraph', '', 'Tail paragraph'].join('\n')
    const { container } = render(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor ref={editorRef} id="body" labelId="body-label" variant="inline" chromeless value={source} onChange={() => {}} />
      </>,
    )

    const dom = await visualTextbox()
    await waitFor(() => expect(dom.textContent).toContain('Intro paragraph'))

    // 通过块菜单插入真实表格，光标自动落入首个单元格，触发 table BubbleMenu 浮动工具栏
    act(() => editorRef.current?.toggleInsertMenu())
    await screen.findByRole('listbox', { name: 'Insert Markdown block' })
    fireEvent.mouseDown(screen.getByRole('option', { name: /Table/ }))

    const tableToolbar = await screen.findByRole('toolbar', { name: 'Table tools' }, { timeout: 2000 })
    const addRowButton = within(tableToolbar).getByRole('button', { name: 'Add row' })
    expect(addRowButton).toBeDefined()
    expect(addRowButton.textContent).toBe('Row')
    expect(within(tableToolbar).getByRole('button', { name: 'Delete row' }).textContent).toBe('Row')
    expect(within(tableToolbar).getByRole('button', { name: 'Delete table' })).toBeDefined()
    // 验证 EditorContent 上方不存在静态流式表格工具栏
    expect(container.querySelectorAll('.mb-3')).toHaveLength(0)
  })

  it('围栏代码块与行内代码中的图片语法示例不触发非法图片路径告警，正文真实非法路径仍拦截', async () => {
    const safeWithCodeExample = [
      '## 图片语法示例',
      '',
      '行内写法 `![示例](/media/<media-uuid>)` 与下方代码块都不应触发告警：',
      '',
      '```markdown',
      '![图片说明](/media/<media-uuid>)',
      '```',
      '',
      '~~~markdown',
      '![相对路径](./local.png)',
      '~~~',
    ].join('\n')

    expect(findFirstDisallowedImageSrc(safeWithCodeExample)).toBeNull()
    expect(findFirstDisallowedImageSrc('真实非法图：![bad](/media/<media-uuid>)')).toBe(
      '/media/<media-uuid>',
    )

    const warnSpy = vi.spyOn(toast, 'warning').mockImplementation(() => '')
    render(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor
          id="body"
          labelId="body-label"
          value={safeWithCodeExample}
          onChange={() => {}}
        />
      </>,
    )

    const dom = await visualTextbox()
    await waitFor(() => expect(dom.textContent).toContain('图片语法示例'))
    expect(warnSpy).not.toHaveBeenCalled()
    warnSpy.mockRestore()
  })

  it('数学公式点击在公式附近弹出浮层而不占用正文顶部流，代码块统一顶栏支持语言互切与一键删除，提示卡片支持解包与删除', async () => {
    const onChange = vi.fn()
    const source = [
      'Inline math $$E = mc^2$$ here.',
      '',
      '```mermaid',
      'flowchart LR',
      '  A --> B',
      '```',
      '',
      '> [!NOTE]',
      '> Important callout body.',
    ].join('\n')

    const { container } = render(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor id="body" labelId="body-label" variant="inline" chromeless value={source} onChange={onChange} />
      </>,
    )

    const dom = await visualTextbox()
    await waitFor(() => expect(dom.querySelector('[data-type="inline-math"]')).not.toBeNull())

    // 点击公式节点弹出贴身 fixed dialog，正文上方无静态 .mb-3 横条
    fireEvent.click(dom.querySelector('[data-type="inline-math"]')!)
    const mathDialog = await screen.findByRole('dialog', { name: 'Edit formula (LaTeX)' })
    expect(mathDialog.className).toContain('fixed')
    expect(container.querySelectorAll('.mb-3')).toHaveLength(0)

    const mathInput = within(mathDialog).getByRole('textbox') as HTMLInputElement
    fireEvent.change(mathInput, { target: { value: 'a^2 + b^2 = c^2' } })
    fireEvent.click(within(mathDialog).getByRole('button', { name: 'Apply' }))
    await waitFor(() => {
      const latest = onChange.mock.calls.at(-1)?.[0] as string | undefined
      expect(latest).toContain('$$a^2 + b^2 = c^2$$')
    })

    // Mermaid 代码块复用完全统一的代码块顶栏（含 meta 输入框）与可选 Preview/Edit 能力，切换为普通语言后自动移除预览按钮
    const langInput = screen.getByLabelText('Code language') as HTMLInputElement
    expect(langInput.value).toBe('mermaid')
    const mermaidMetaInput = screen.getByLabelText('Code fence meta') as HTMLInputElement
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDefined()
    fireEvent.change(mermaidMetaInput, { target: { value: 'title="发布流程"' } })
    await waitFor(() => {
      const latest = onChange.mock.calls.at(-1)?.[0] as string | undefined
      expect(latest).toContain('```mermaid title="发布流程"')
    })
    fireEvent.change(langInput, { target: { value: 'markdown' } })
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull()
      expect(screen.getByLabelText('Code fence meta')).toBeDefined()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Delete code block' }))
    await waitFor(() => {
      expect(screen.queryByLabelText('Code language')).toBeNull()
    })

    // 提示卡片支持一键转为普通段落或删除
    fireEvent.click(screen.getByRole('button', { name: 'Turn callout into paragraph' }))
    await waitFor(() => {
      expect(dom.querySelector('.markdown-alert')).toBeNull()
      expect(dom.textContent).toContain('Important callout body.')
    })
  })

  it('行内脚注上标按序编号为 [1]，点击弹出贴身浮层可直接同步修改文末脚注内容与标识', async () => {
    const onChange = vi.fn()
    const source = ['Hello world.[^ref]', '', '[^ref]: Initial note.'].join('\n')

    render(
      <>
        <label id="body-label">Body</label>
        <MarkdownEditor id="body" labelId="body-label" variant="inline" chromeless value={source} onChange={onChange} />
      </>,
    )

    const dom = await visualTextbox()
    const refButton = await screen.findByRole('button', { name: 'Footnote 1 (ref)' })
    expect(refButton.textContent).toBe('[1]')
    expect(dom.querySelector('[data-footnote-definition]')?.textContent).toContain('Initial note.')

    fireEvent.click(refButton)
    const dialog = await screen.findByRole('dialog', { name: 'Edit footnote' })
    expect(dialog.className).toContain('fixed')

    const bodyInput = within(dialog).getByLabelText('Footnote content…') as HTMLInputElement
    expect(bodyInput.value).toBe('Initial note.')
    fireEvent.change(bodyInput, { target: { value: 'Updated footnote body.' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply' }))

    await waitFor(() => {
      const latest = onChange.mock.calls.at(-1)?.[0] as string | undefined
      expect(latest).toContain('[^ref]: Updated footnote body.')
    })
  })
})
