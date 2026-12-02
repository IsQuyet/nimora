import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CodeBlock } from './code-block'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('CodeBlock 公共代码复制容器', () => {
  it('不污染 pre code 纯文本，点击复制按钮可复制代码内容', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    const { container } = render(
      <CodeBlock className="language-ts" data-language="ts">
        <code>{'const x = 1\nconsole.log(x)'}</code>
      </CodeBlock>,
    )

    expect(screen.getByText('ts')).toBeDefined()
    expect(container.querySelector('pre code')?.textContent).toBe('const x = 1\nconsole.log(x)')

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy code' }))
    })

    expect(writeText).toHaveBeenCalledWith('const x = 1\nconsole.log(x)')
    expect(screen.getByRole('button', { name: 'Copied code' })).toBeDefined()
  })

  it('存在 data-title 时在顶栏展示代码文件名且不污染代码正文', () => {
    const { container } = render(
      <CodeBlock className="language-ts" data-language="ts" data-title="src/auth.ts">
        <code>export const ok = true</code>
      </CodeBlock>,
    )

    expect(screen.getByText('ts')).toBeDefined()
    expect(screen.getByText('src/auth.ts')).toBeDefined()
    expect(container.querySelector('pre code')?.textContent).toBe('export const ok = true')
  })
})
