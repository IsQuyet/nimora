// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  FloatingDock,
  FloatingDockButton,
  FloatingDockDivider,
  FloatingDockSegment,
  FloatingDockStatus,
} from './floating-dock'

describe('FloatingDock', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('renders dock buttons, segments, status indicator, and handles clicks', () => {
    const onToc = vi.fn()
    const onMode = vi.fn()
    const onStatus = vi.fn()
    render(
      <FloatingDock label="Page actions" subtle>
        <FloatingDockSegment
          label="View mode"
          value="source"
          onValueChange={onMode}
          options={[
            { value: 'source', label: 'Source' },
            { value: 'preview', label: 'Preview' },
          ]}
        />
        <FloatingDockDivider />
        <FloatingDockButton icon={<span>T</span>} label="Contents" onClick={onToc} />
        <FloatingDockStatus label="Save state" text="Saved" tone="active" liveRole="status" onClick={onStatus} />
        <FloatingDockButton icon={<span>C</span>} label="Comments" badge={3} tone="primary" />
      </FloatingDock>,
    )

    const nav = screen.getByRole('navigation', { name: 'Page actions' })
    expect(nav).toBeTruthy()
    expect(nav.parentElement?.className).not.toContain('md:hidden')
    expect(screen.getByText('3')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Saved')

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    expect(onMode).toHaveBeenCalledWith('preview')

    fireEvent.click(screen.getByRole('button', { name: 'Contents' }))
    expect(onToc).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Save state' }))
    expect(onStatus).toHaveBeenCalledTimes(1)
  })

  it('supports mobile-only visibility and hides when an editable element receives focus', () => {
    render(
      <div>
        <input aria-label="Search input" />
        <FloatingDock label="Article tools" visibility="mobile">
          <FloatingDockButton icon={<span>T</span>} label="Contents" />
        </FloatingDock>
      </div>,
    )

    const wrapper = screen.getByRole('navigation', { name: 'Article tools' }).parentElement!
    expect(wrapper.className).toContain('md:hidden')
    expect(wrapper.getAttribute('aria-hidden')).toBeNull()

    act(() => {
      fireEvent.focusIn(screen.getByLabelText('Search input'))
    })
    expect(wrapper.getAttribute('aria-hidden')).toBe('true')
  })

  it('automatically hides when an open dialog/sheet appears in the DOM', () => {
    const { container } = render(
      <div>
        <div role="dialog" data-state="open">
          Drawer
        </div>
        <FloatingDock label="Article tools">
          <FloatingDockButton icon={<span>T</span>} label="Contents" />
        </FloatingDock>
      </div>,
    )

    const wrapper = container.querySelector('[data-floating-dock]')!
    expect(wrapper.getAttribute('aria-hidden')).toBe('true')
  })
})
