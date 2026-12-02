import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
import { MarkdownContent } from './content'

describe('Markdown 正文', () => {
  it('显示正文、GFM 内容及代码高亮', async () => {
    const source = `# Article

A **bold** paragraph with [a link](/blog/another-post).

| Name | Value |
| --- | --- |
| Example | 1 |

- [x] Finished

~~Old text~~

A reference.[^note]

[^note]: Reference text.

\`\`\`js
const message = "hello"
\`\`\`
`
    const { container } = render(await MarkdownContent({ source }))

    expect(screen.getByText('Article', { selector: 'h1' })).toBeDefined()
    expect(container.querySelector('strong')?.textContent).toBe('bold')
    expect(screen.getByRole('link', { name: 'a link' }).getAttribute('href'))
      .toBe('/blog/another-post')
    expect(screen.getByRole('table')).toBeDefined()
    expect(container.querySelector('.markdown-table-wrap > table')).not.toBeNull()
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(true)
    expect(container.querySelector('del')?.textContent).toBe('Old text')
    expect(container.querySelector('a[data-footnote-ref]')).not.toBeNull()
    expect(screen.getByText('Reference text.')).toBeDefined()
    const backref = container.querySelector('a[data-footnote-backref]')
    expect(backref?.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    expect(backref?.textContent).not.toContain('↩')
    expect(container.querySelector('[data-footnotes] h2 a')).toBeNull()
    expect(container.querySelector('pre code')?.textContent?.trimEnd())
      .toBe('const message = "hello"')
    expect(container.querySelector('pre code span')).not.toBeNull()
  })

  it('各级正文标题都有可访问的定位链接，同名标题去重且重新渲染后地址一致', async () => {
    const source = [
      '# Hello, **world**!',
      '## 数据开放',
      '### 数据开放',
      '#### Four `words`',
      '##### Fifth',
      '###### Sixth',
    ].join('\n\n')
    const ids = ['hello-world', '数据开放', '数据开放-1', 'four-words', 'fifth', 'sixth']
    const { rerender } = render(await MarkdownContent({ source }))

    const headings = screen.getAllByRole('heading')
    expect(headings.map(heading => heading.id)).toEqual(ids)
    for (const [index, heading] of headings.entries()) {
      const link = within(heading).getByRole('link', { name: 'Link to this section' })
      expect(link.getAttribute('href')).toBe(`#${ids[index]}`)
      expect(link.textContent).toBe('#')
      expect((link as HTMLAnchorElement).tabIndex).toBe(0)
    }

    rerender(await MarkdownContent({ source }))
    expect(screen.getAllByRole('heading').map(heading => heading.id)).toEqual(ids)
  })

  it.each([
    ['rust', 'fn main() { println!("hello"); }', 'fn'],
    ['sql', 'SELECT title FROM posts WHERE id = 1;', 'SELECT'],
    ['bash', 'echo "$HOME"', 'echo'],
    ['ts', 'interface Post { title: string }', 'interface'],
  ])('按 %s 语言识别语法关键字并保留代码原文', async (language, source, keyword) => {
    const { container } = render(await MarkdownContent({ source: `\`\`\`${language}\n${source}\n\`\`\`` }))
    expect(container.querySelector('pre code')?.textContent?.trimEnd()).toBe(source)
    const tokens = Array.from(container.querySelectorAll('pre code span[style]'))
    expect(tokens.some(token => token.textContent === keyword)).toBe(true)
  })

  it.each([
    ['java', 'public class Main { }'],
    ['kotlin', 'fun main() { println("hi") }'],
    ['kt', 'fun main() { println("hi") }'],
    ['swift', 'let value: Int = 1'],
    ['ruby', 'def hi; puts "x"; end'],
    ['rb', 'def hi; puts "x"; end'],
    ['php', '<?php echo "x";'],
    ['csharp', 'public class Main { }'],
    ['cs', 'public class Main { }'],
    ['c#', 'public class Main { }'],
    ['xml', '<a b="c"/>'],
    ['scss', '.a { .b { color: red; } }'],
    ['less', '@color: red;\n.a { color: @color; }'],
    ['jsonc', '{ // comment\n  "a": 1 }'],
    ['ini', '[section]\nkey=value'],
    ['vue', '<template><div /></template>'],
    ['graphql', 'query { viewer { id } }'],
    ['gql', 'query { viewer { id } }'],
    ['nginx', 'server { listen 80; }'],
    ['dockerfile', 'FROM node:24\nRUN npm ci'],
    ['docker', 'FROM node:24\nRUN npm ci'],
  ])('按 %s 语言高亮并保留代码原文', async (language, source) => {
    const { container } = render(await MarkdownContent({ source: `\`\`\`${language}\n${source}\n\`\`\`` }))
    expect(container.querySelector('pre code')?.textContent?.trimEnd()).toBe(source)
    expect(container.querySelector('pre code span[style]')).not.toBeNull()
  })

  it('未知语言与无语言代码保持纯文本，行内代码不猜测为 JavaScript', async () => {
    const source = 'Inline `const value = 1`.\n\n```unknown-language\nfn main() {}\n```\n\n```\nplain text\n```'
    const { container } = render(await MarkdownContent({ source }))
    const blocks = container.querySelectorAll('pre code')
    expect(blocks[0].textContent?.trimEnd()).toBe('fn main() {}')
    expect(blocks[1].textContent?.trimEnd()).toBe('plain text')
    expect(Array.from(blocks[0].querySelectorAll('span[style]')).some(token => token.textContent === 'fn')).toBe(false)
    expect(container.querySelector('p code')?.textContent).toBe('const value = 1')
    expect(container.querySelector('p code span')).toBeNull()
  })

  it('代码块保留内部空行，并支持围栏元数据 title、指定行高亮与行号展示（收口进统一顶栏无多余 figcaption）', async () => {
    const { container } = render(
      await MarkdownContent({
        source: '```js {1,3} title="Example.js" showLineNumbers\nconst first = 1\n\nconst second = 2\n```',
      }),
    )
    expect(container.querySelector('pre code')?.textContent).toBe('const first = 1\n\nconst second = 2')
    expect(screen.getByText('Example.js')).toBeDefined()
    expect(container.querySelectorAll('[data-highlighted-line]')).toHaveLength(2)
    expect(container.querySelector('code[data-line-numbers]')).not.toBeNull()
    expect(container.querySelector('figcaption')).toBeNull()
  })

  it('代码中的 HTML 作为代码显示，不变成可执行节点', async () => {
    const code = '<script>alert("example")</script>\n<Widget />'
    const { container } = render(await MarkdownContent({ source: `\`\`\`html\n${code}\n\`\`\`` }))
    expect(container.querySelector('pre code')?.textContent).toBe(code)
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('widget')).toBeNull()
  })

  it('正文是内容，不执行 JavaScript 表达式或渲染原始 HTML', async () => {
    const source = `Value: {1 + 1}

<script>alert('example')</script>

<Widget />
`
    const { container } = render(await MarkdownContent({ source }))

    expect(screen.getByText('Value: {1 + 1}')).toBeDefined()
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('widget')).toBeNull()
  })

  it('同一脚注被多次引用时，返回链接保留图标与序号上标', async () => {
    const { container } = render(await MarkdownContent({ source: 'A[^n] and B[^n].\n\n[^n]: Body.' }))
    const backrefs = container.querySelectorAll('a[data-footnote-backref]')
    expect(backrefs).toHaveLength(2)
    expect(backrefs[0].querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    expect(backrefs[0].querySelector('sup')).toBeNull()
    expect(backrefs[1].querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    expect(backrefs[1].querySelector('sup')?.textContent).toBe('2')
  })
})
