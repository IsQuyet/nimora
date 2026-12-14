import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  AnimatedBackground,
  type AnimatedBackgroundProps,
} from './animated-background'

function Background(props: Omit<AnimatedBackgroundProps, 'children'>) {
  return (
    <AnimatedBackground {...props}>
      <button data-id="a">A</button>
      <button data-id="b">B</button>
      <button data-id="c">C</button>
    </AnimatedBackground>
  )
}

const selected = (name: string) =>
  screen.getByRole('button', { name }).getAttribute('data-checked')

describe('背景选中状态', () => {
  it('默认值只用于初始化，不覆盖之后的内部选择', () => {
    const { rerender } = render(<Background defaultValue="a" />)
    expect(selected('A')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'B' }))
    rerender(<Background defaultValue="c" />)
    expect(selected('B')).toBe('true')
    expect(selected('C')).toBe('false')
  })

  it('受控时以父组件的值为准，点击只请求改变选择', () => {
    const onValueChange = vi.fn()
    const { rerender } = render(
      <Background value="a" onValueChange={onValueChange} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'B' }))
    expect(onValueChange).toHaveBeenLastCalledWith('b')
    expect(selected('A')).toBe('true')
    rerender(<Background value="b" onValueChange={onValueChange} />)
    expect(selected('B')).toBe('true')
  })

  it('受控的 null 表示不选中，不回退到默认值', () => {
    const { rerender } = render(<Background value="a" defaultValue="b" />)
    rerender(<Background value={null} defaultValue="b" />)
    expect(selected('A')).toBe('false')
    expect(selected('B')).toBe('false')
    expect(selected('C')).toBe('false')
  })

  it('非受控悬停在离开条目时清空选择', () => {
    render(<Background enableHover />)
    const item = screen.getByRole('button', { name: 'A' })
    fireEvent.mouseEnter(item)
    expect(selected('A')).toBe('true')
    fireEvent.mouseLeave(item)
    expect(selected('A')).toBe('false')
  })

  it('受控悬停只通知父组件，由父组件决定何时清空', () => {
    const onValueChange = vi.fn()
    const { rerender } = render(
      <Background value="a" enableHover onValueChange={onValueChange} />,
    )
    fireEvent.mouseLeave(screen.getByRole('button', { name: 'A' }))
    expect(onValueChange).toHaveBeenLastCalledWith(null)
    expect(selected('A')).toBe('true')
    rerender(
      <Background value={null} enableHover onValueChange={onValueChange} />,
    )
    expect(selected('A')).toBe('false')
  })

  it('悬停模式下支持键盘 focus/blur 联动，且透传子元素自身事件', () => {
    const childClick = vi.fn()
    render(
      <AnimatedBackground enableHover fullWidth>
        <button data-id="a" onClick={childClick}>A</button>
        <button data-id="b">B</button>
      </AnimatedBackground>,
    )
    const buttonA = screen.getByRole('button', { name: 'A' })
    fireEvent.focus(buttonA)
    expect(selected('A')).toBe('true')
    fireEvent.blur(buttonA, { relatedTarget: null })
    expect(selected('A')).toBe('false')

    render(
      <AnimatedBackground>
        <button data-id="x" onClick={childClick}>X</button>
      </AnimatedBackground>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'X' }))
    expect(childClick).toHaveBeenCalledOnce()
  })

  it('即使子元素传入 block 覆盖了 flex，前景内容包装层仍保持 relative 与 z-10', () => {
    render(
      <AnimatedBackground enableHover fullWidth className="rounded-2xl bg-accent">
        <a data-id="card" href="#card" className="block p-4">
          <span>Summary title</span>
        </a>
      </AnimatedBackground>,
    )

    const link = screen.getByRole('link', { name: 'Summary title' })
    const wrapper = screen.getByText('Summary title').parentElement

    expect(link.className).toContain('block')
    expect(wrapper?.className).toContain('relative')
    expect(wrapper?.className).toContain('z-10')
  })

  it('悬停滑入同组容器缝隙时保持当前高亮不闪断，移出容器后再清空', () => {
    render(
      <div data-testid="grid">
        <Background enableHover />
      </div>,
    )

    const grid = screen.getByTestId('grid')
    const buttonA = screen.getByRole('button', { name: 'A' })
    const buttonB = screen.getByRole('button', { name: 'B' })

    fireEvent.mouseEnter(buttonA)
    expect(selected('A')).toBe('true')

    // 模拟鼠标从 A 滑入父容器 gap 缝隙
    fireEvent.mouseLeave(buttonA, { relatedTarget: grid })
    expect(selected('A')).toBe('true')

    // 继续滑入 B，直接平滑切换
    fireEvent.mouseEnter(buttonB)
    expect(selected('A')).toBe('false')
    expect(selected('B')).toBe('true')

    // 模拟鼠标从 B 直接划向相邻兄弟元素 A（无 gap 紧贴场景），直接平滑切换到 A
    fireEvent.mouseLeave(buttonB, { relatedTarget: buttonA })
    fireEvent.mouseEnter(buttonA)
    expect(selected('B')).toBe('false')
    expect(selected('A')).toBe('true')

    // 再次进入缝隙并彻底离开父容器时才清空
    fireEvent.mouseLeave(buttonA, { relatedTarget: grid })
    expect(selected('A')).toBe('true')
    fireEvent.mouseLeave(grid)
    expect(selected('A')).toBe('false')
  })
})
