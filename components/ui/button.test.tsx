import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Button } from './button'

const magneticSpy = vi.fn()

vi.mock('@/components/motion/magnetic', () => ({
  Magnetic: ({
    children,
    asChild,
    disabled,
  }: {
    children: React.ReactNode
    asChild?: boolean
    disabled?: boolean
  }) => {
    magneticSpy({ asChild, disabled })
    return <>{children}</>
  },
}))

describe('统一 Button 默认磁吸策略', () => {
  it.each(['default', 'outline', 'secondary', 'destructive'] as const)(
    '实体外形常规按钮 variant=%s 默认启用 asChild 磁吸且不新增包裹 div',
    variant => {
      magneticSpy.mockClear()
      const { container } = render(
        <Button variant={variant} className="w-full">
          Action
        </Button>,
      )

      expect(magneticSpy).toHaveBeenCalledWith({ asChild: true, disabled: false })
      expect(container.firstElementChild?.tagName).toBe('BUTTON')
      expect(screen.getByRole('button', { name: 'Action' }).className).toContain('w-full')
    },
  )

  it.each([
    { variant: 'ghost' as const, size: 'default' as const },
    { variant: 'quiet' as const, size: 'default' as const },
    { variant: 'link' as const, size: 'default' as const },
    { variant: 'default' as const, size: 'icon' as const },
    { variant: 'outline' as const, size: 'icon-sm' as const },
    { variant: 'secondary' as const, size: 'text' as const },
  ])('非实体或紧凑按钮 ($variant / $size) 默认不启用磁吸', ({ variant, size }) => {
    magneticSpy.mockClear()
    render(
      <Button variant={variant} size={size}>
        Compact
      </Button>,
    )
    expect(magneticSpy).not.toHaveBeenCalled()
  })

  it('disabled 状态透传给 Magnetic 暂停磁吸，并支持 magnetic 属性显式覆盖', () => {
    magneticSpy.mockClear()
    render(<Button disabled>Locked</Button>)
    expect(magneticSpy).toHaveBeenCalledWith({ asChild: true, disabled: true })

    magneticSpy.mockClear()
    render(<Button magnetic={false}>Opt out</Button>)
    expect(magneticSpy).not.toHaveBeenCalled()

    magneticSpy.mockClear()
    render(
      <Button variant="quiet" magnetic asChild>
        <a href="https://example.com">Opt in</a>
      </Button>,
    )
    expect(magneticSpy).toHaveBeenCalledWith({ asChild: true, disabled: false })
    expect(screen.getByRole('link', { name: 'Opt in' }).getAttribute('href')).toBe('https://example.com')
  })
})
