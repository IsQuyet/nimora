// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MobileDock, MobileDockButton, MobileDockDivider } from './mobile-dock'

describe('MobileDock', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('renders dock buttons with optional badges and handles clicks', () => {
    const onToc = vi.fn()
    render(
      <MobileDock label="Page actions">
        <MobileDockButton icon={<span>T</span>} label="Contents" onClick={onToc} />
        <MobileDockDivider />
        <MobileDockButton icon={<span>C</span>} label="Comments" badge={3} tone="primary" />
      </MobileDock>,
    )

    const nav = screen.getByRole('navigation', { name: 'Page actions' })
    expect(nav).toBeTruthy()
    expect(screen.getByText('3')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Contents' }))
    expect(onToc).toHaveBeenCalledTimes(1)
  })

  it('hides when an editable element receives focus', () => {
    render(
      <div>
        <input aria-label="Search input" />
        <MobileDock label="Article tools">
          <MobileDockButton icon={<span>T</span>} label="Contents" />
        </MobileDock>
      </div>,
    )

    const wrapper = screen.getByRole('navigation', { name: 'Article tools' }).parentElement!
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
        <MobileDock label="Article tools">
          <MobileDockButton icon={<span>T</span>} label="Contents" />
        </MobileDock>
      </div>,
    )

    const wrapper = container.querySelector('[data-mobile-dock]')!
    expect(wrapper.getAttribute('aria-hidden')).toBe('true')
  })

  it('supports desktop+mobile visibility="all" mode without md:hidden', () => {
    const { container } = render(
      <MobileDock label="Unified actions" visibility="all" subtle>
        <MobileDockButton icon={<span>E</span>} label="Edit inline" displayLabel="Edit" responsiveLabel />
      </MobileDock>,
    )

    const wrapper = container.querySelector('[data-mobile-dock]')!
    expect(wrapper.className).not.toContain('md:hidden')
    const btn = screen.getByRole('button', { name: 'Edit inline' })
    expect(btn.textContent).toContain('Edit')
  })
})
