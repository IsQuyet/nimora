import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MarkdownManager } from '@tiptap/markdown'
import StarterKit from '@tiptap/starter-kit'
import { renderToReactElement } from '@tiptap/static-renderer/pm/react'
import { fenceTitle, MarkdownCodeBlock, Mermaid } from '../code-fence'
import { MarkdownEditor } from './editor'
import { MermaidBlock } from './mermaid-block'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mermaid = vi.hoisted(() => ({ initialize: vi.fn(), render: vi.fn() }))
const theme = vi.hoisted(() => ({ resolvedTheme: 'light' as string | undefined }))

vi.mock('mermaid', () => ({ default: mermaid }))
vi.mock('next-themes', () => ({ useTheme: () => theme }))
vi.mock('server-only', () => ({}))
import { hashMermaidSource } from '../mermaid-static'
import { MarkdownContent } from '../server/content'
import { MarkdownPre } from './markdown-pre'
import { MermaidDiagram } from './mermaid-diagram'

const diagramSource = 'graph TD\n  A-->B'
const diagramMarkdown = `\`\`\`mermaid\n${diagramSource}\n\`\`\``

describe('Mermaid 图表渲染', () => {
  beforeEach(() => {
    mermaid.initialize.mockReset()
    mermaid.render.mockReset()
    theme.resolvedTheme = 'light'
  })

  it('公开阅读页在有预渲染 SVG 缓存时通过无脚本 img 沙箱直接输出亮/暗静态图，绝不触发客户端 mermaid 运行时', async () => {
    const hash = hashMermaidSource(diagramSource)
    const { container } = render(
      await MarkdownContent({
        source: diagramMarkdown,
        mermaidSvgs: {
          [hash]: {
            light: '<svg xmlns="http://www.w3.org/2000/svg" data-theme="light"></svg>',
            dark: '<svg xmlns="http://www.w3.org/2000/svg" data-theme="dark"></svg>',
          },
        },
      }),
    )

    const imgs = screen.getAllByRole('img', { name: 'Mermaid diagram' })
    expect(imgs).toHaveLength(2)
    expect(imgs[0]?.getAttribute('src')).toContain('data:image/svg+xml;charset=utf-8,')
    expect(imgs[0]?.getAttribute('src')).toContain('light')
    expect(imgs[1]?.getAttribute('src')).toContain('dark')
    expect(container.querySelector('pre')).toBeNull()
    expect(container.querySelector('figure svg')).toBeNull()
    expect(mermaid.render).not.toHaveBeenCalled()
  })

  it('公开阅读页在无预渲染缓存时（如 Seed 或 CLI 导入）按需懒加载客户端安全沙箱渲染兜底', async () => {
    mermaid.render.mockResolvedValue({ svg: '<svg data-theme="fallback-diagram"></svg>' })
    const { container } = render(await MarkdownContent({ source: `前文\n\n${diagramMarkdown}\n\n后文 **加粗**` }))

    expect(container.querySelector('strong')?.textContent).toBe('加粗')
    await waitFor(() => {
      const img = screen.getByRole('img', { name: 'Mermaid diagram' })
      expect(img.getAttribute('src')).toContain('data:image/svg+xml;charset=utf-8,')
      expect(img.getAttribute('src')).toContain('fallback-diagram')
    })
    expect(mermaid.render).toHaveBeenCalledTimes(1)
  })

  it('静态图表与常驻编辑器共用内容，切换权限或取消不改稿，确认后可重新读取', async () => {
    const extensions = [StarterKit.configure({ codeBlock: false }), MarkdownCodeBlock, Mermaid]
    const markdown = new MarkdownManager({ extensions })
    const source = diagramMarkdown.replace('```mermaid', '```mermaid title="流程"')
    const image = '<svg xmlns="http://www.w3.org/2000/svg" data-theme="cached"></svg>'
    const mermaidSvgs = { [hashMermaidSource(diagramSource)]: { light: image, dark: image } }
    const staticView = (value: string) => renderToStaticMarkup(renderToReactElement({
      extensions,
      content: markdown.parse(value),
      options: { nodeMapping: {
        mermaid: ({ node }) => <MermaidBlock source={node.attrs.source} title={fenceTitle(node.attrs.meta)} mermaidSvgs={mermaidSvgs} />,
      } },
    }))
    const html = staticView(source)
    const changed = vi.fn<(value: string) => void>()
    const editor = (editable: boolean) => (
      <MarkdownEditor id="diagram" labelId="diagram-label" chromeless editable={editable}
        value={source} mermaidSvgs={mermaidSvgs} onChange={changed} />
    )
    const { rerender } = render(editor(false))
    const graph = (await screen.findAllByRole('img', { name: '流程' }))[0]
    expect(html).toContain(graph.getAttribute('src'))
    expect(screen.queryByRole('button', { name: 'Edit Mermaid diagram' })).toBeNull()
    rerender(editor(true))
    fireEvent.doubleClick(graph)
    const draft = screen.getByLabelText('Source')
    fireEvent.mouseDown(draft)
    fireEvent.change(draft, { target: { value: 'graph LR\nX-->Y' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    rerender(editor(false))
    expect(graph.isConnected).toBe(true)
    expect(changed).not.toHaveBeenCalled()
    rerender(editor(true))
    fireEvent.click(screen.getByRole('button', { name: 'Edit Mermaid diagram' }))
    fireEvent.change(screen.getByLabelText('Source'), { target: { value: 'graph LR\nX-->Y' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    const saved = changed.mock.lastCall?.[0] ?? ''
    expect(saved).toContain('graph LR\nX-->Y')
    expect(markdown.parse(saved)).toEqual(markdown.parse(source.replace(diagramSource, 'graph LR\nX-->Y')))
  })

  it('其他语言的代码块与空 mermaid 围栏保持普通代码块', async () => {
    const { container } = render(await MarkdownContent({ source: '```js\nconst a = 1\n```\n\n```mermaid\n\n```' }))
    expect(mermaid.render).not.toHaveBeenCalled()
    expect(container.querySelectorAll('pre').length).toBe(2)
  })

  it('编辑器内 MermaidDiagram 组件按严格安全级别与主题动态预览并在语法错误时回退源码', async () => {
    mermaid.render.mockResolvedValue({ svg: '<svg data-theme="editor-diagram"></svg>' })
    theme.resolvedTheme = 'dark'

    const { rerender } = render(
      <MermaidDiagram source={diagramSource} fallback={<pre><code>{diagramSource}</code></pre>} />,
    )

    await waitFor(() => {
      const img = screen.getByRole('img', { name: 'Mermaid diagram' })
      expect(img.getAttribute('src')).toContain('editor-diagram')
    })
    expect(mermaid.initialize).toHaveBeenCalledWith(expect.objectContaining({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      htmlLabels: false,
      theme: 'dark',
    }))

    mermaid.render.mockRejectedValueOnce(new Error('Parse error'))
    rerender(<MermaidDiagram source="invalid -->" fallback={<pre><code>invalid --&gt;</code></pre>} />)
    await waitFor(() => expect(screen.getByText(/Diagram could not be rendered/)).toBeDefined())
  })

  it('围栏元数据 title 在静态缓存直出与客户端懒加载兜底两种路径下均展示在统一顶栏，且支持一键复制 Mermaid 源码', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    const titledMarkdown = `\`\`\`mermaid title="发布流程"\n${diagramSource}\n\`\`\``
    const hash = hashMermaidSource(diagramSource)

    // 1. 静态缓存命中路径：统一顶栏展示 mermaid / 发布流程 与 Copy 源码按钮，不重复输出 figcaption
    const { container, unmount } = render(
      await MarkdownContent({
        source: titledMarkdown,
        mermaidSvgs: {
          [hash]: {
            light: '<svg xmlns="http://www.w3.org/2000/svg" data-theme="light"></svg>',
            dark: '<svg xmlns="http://www.w3.org/2000/svg" data-theme="dark"></svg>',
          },
        },
      }),
    )

    expect(screen.getAllByRole('img', { name: '发布流程' })).toHaveLength(2)
    expect(screen.getByText('mermaid')).toBeDefined()
    expect(screen.getByText('发布流程')).toBeDefined()
    expect(container.querySelector('figcaption')).toBeNull()
    expect(mermaid.render).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy code' }))
    })
    expect(writeText).toHaveBeenCalledWith(diagramSource)
    unmount()

    // 2. 缺缓存懒加载兜底路径：同样共享统一顶栏与标题展示
    mermaid.render.mockResolvedValue({ svg: '<svg data-theme="titled-fallback"></svg>' })
    const fallbackResult = render(await MarkdownContent({ source: titledMarkdown }))

    await waitFor(() => {
      const img = screen.getByRole('img', { name: '发布流程' })
      expect(img.getAttribute('src')).toContain('titled-fallback')
    })
    expect(screen.getByText('mermaid')).toBeDefined()
    expect(screen.getByText('发布流程')).toBeDefined()
    expect(fallbackResult.container.querySelector('figcaption')).toBeNull()
  })

  it('当 React 19 RSC 将高亮 children 懒序列化为非普通元素时，仍通过 data-mermaid-source 正常命中缓存并渲染图表', () => {
    const hash = hashMermaidSource(diagramSource)
    const opaqueLazyChildren = {
      $$typeof: Symbol.for('react.lazy'),
      _payload: { status: 'fulfilled' },
      _init: () => null,
    } as unknown as React.ReactNode
    const { container } = render(
      <MarkdownPre
        data-language="mermaid"
        data-mermaid-source={diagramSource}
        mermaidSvgs={{
          [hash]: {
            light: '<svg xmlns="http://www.w3.org/2000/svg" data-theme="rsc-light"></svg>',
            dark: '<svg xmlns="http://www.w3.org/2000/svg" data-theme="rsc-dark"></svg>',
          },
        }}
      >
        {opaqueLazyChildren}
      </MarkdownPre>,
    )

    const imgs = screen.getAllByRole('img', { name: 'Mermaid diagram' })
    expect(imgs).toHaveLength(2)
    expect(imgs[0]?.getAttribute('src')).toContain('rsc-light')
    expect(container.querySelector('pre')).toBeNull()
  })
})
