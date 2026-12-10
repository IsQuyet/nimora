// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { PostReadingFooter } from './post-reading-footer'

afterEach(() => {
  cleanup()
})

describe('PostReadingFooter', () => {
  it('既无站内关联也无相邻文章时不渲染任何内容', () => {
    const { container } = render(
      <PostReadingFooter
        locale="zh"
        footer={{ connections: [], newer: null, older: null }}
      />,
    )
    expect(container.firstChild).toBeNull()
  })

  it('按中文词典渲染三态站内关联与较新/较早一篇链接', () => {
    render(
      <PostReadingFooter
        locale="zh"
        footer={{
          connections: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              title: '双向关联文章',
              publishedAt: '2026-01-03T00:00:00.000Z',
              relation: 'mutual',
            },
            {
              id: '22222222-2222-4222-8222-222222222222',
              title: '正向提及文章',
              publishedAt: '2026-01-02T00:00:00.000Z',
              relation: 'outgoing',
            },
            {
              id: '33333333-3333-4333-8333-333333333333',
              title: '反向提及文章',
              publishedAt: '2026-01-01T00:00:00.000Z',
              relation: 'incoming',
            },
          ],
          newer: {
            id: '44444444-4444-4444-8444-444444444444',
            title: '更新的相邻篇',
            publishedAt: '2026-01-05T00:00:00.000Z',
          },
          older: {
            id: '55555555-5555-4555-8555-555555555555',
            title: '更早的相邻篇',
            publishedAt: '2026-01-01T00:00:00.000Z',
          },
        }}
      />,
    )

    expect(screen.getByRole('heading', { name: '站内关联' })).toBeTruthy()
    expect(screen.getByText('相互提及')).toBeTruthy()
    expect(screen.getByText('文中提及')).toBeTruthy()
    expect(screen.getByText('提及本文')).toBeTruthy()
    expect(screen.getByRole('link', { name: /双向关联文章/ }).getAttribute('href')).toBe(
      '/blog/11111111-1111-4111-8111-111111111111',
    )

    const nav = screen.getByRole('navigation', { name: '相邻文章导航' })
    expect(nav.textContent).toContain('较新一篇')
    expect(nav.textContent).toContain('更新的相邻篇')
    expect(nav.textContent).toContain('较早一篇')
    expect(nav.textContent).toContain('更早的相邻篇')
  })

  it('无站内关联时自动隐藏关联区块，并对称展示边界占位与英文翻页标签', () => {
    render(
      <PostReadingFooter
        locale="en"
        footer={{
          connections: [],
          newer: null,
          older: {
            id: '55555555-5555-4555-8555-555555555555',
            title: 'Earlier Note',
            publishedAt: '2026-01-01T00:00:00.000Z',
          },
        }}
      />,
    )

    expect(screen.queryByRole('heading', { name: 'Connections' })).toBeNull()
    const nav = screen.getByRole('navigation', { name: 'Adjacent posts' })
    expect(nav.textContent).toContain('Newer')
    expect(nav.textContent).toContain('Already the latest')
    expect(nav.textContent).toContain('Older')
    expect(nav.textContent).toContain('Earlier Note')
    expect(screen.queryByRole('link', { name: /Newer/ })).toBeNull()
    expect(screen.getByRole('link', { name: /Earlier Note/ }).getAttribute('href')).toBe(
      '/blog/55555555-5555-4555-8555-555555555555',
    )
  })

  it('缺少较早一篇时在右侧渲染不可点击的对称中文占位', () => {
    render(
      <PostReadingFooter
        locale="zh"
        footer={{
          connections: [],
          newer: {
            id: '44444444-4444-4444-8444-444444444444',
            title: '更新一篇',
            publishedAt: '2026-01-05T00:00:00.000Z',
          },
          older: null,
        }}
      />,
    )

    const nav = screen.getByRole('navigation', { name: '相邻文章导航' })
    expect(nav.textContent).toContain('较早一篇')
    expect(nav.textContent).toContain('已是最早一篇')
    expect(screen.queryByRole('link', { name: /较早一篇/ })).toBeNull()
    expect(screen.getByRole('link', { name: /更新一篇/ }).getAttribute('href')).toBe(
      '/blog/44444444-4444-4444-8444-444444444444',
    )
  })
})
