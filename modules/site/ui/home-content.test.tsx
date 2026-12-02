import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { HomepageData } from '../home-model'
import { HomeContent } from './home-content'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

function createFixture(): HomepageData {
  return {
    profile: {
      name: 'Author',
      role: 'Engineer',
      description: 'Personal publishing space.',
      email: '',
      socialLinks: [],
    },
    writing: {
      section: {
        sectionKey: 'writing',
        title: 'Writing',
        visible: false,
        sortOrder: 1,
        sourceMode: 'latest',
        maxItems: 4,
      },
      posts: [],
    },
    sections: [
      {
        kind: 'projects',
        section: {
          sectionKey: 'projects',
          title: 'Selected projects',
          visible: true,
          sortOrder: 2,
          sourceMode: 'manual',
          maxItems: 6,
        },
        items: [
          {
            id: 'proj-text-only',
            name: 'Nimora',
            description: 'PostgreSQL-backed personal publishing site.',
            link: 'https://example.com/nimora',
            video: '',
          },
          {
            id: 'proj-with-video',
            name: 'Nimora Video',
            description: 'Project with preview video.',
            link: 'https://example.com/nimora-video',
            video: 'https://example.com/demo.mp4',
          },
        ],
      },
    ],
  }
}

describe('HomeContent Selected projects 整卡点击热区', () => {
  it('无视频的项目整张卡片本身就是单个外部链接，且不带负外边距防止高亮裁切文本或左偏', () => {
    render(<HomeContent data={createFixture()} />)

    const textOnlyLink = screen.getByRole('link', { name: /Nimora PostgreSQL-backed personal publishing site\./ })
    expect(textOnlyLink.getAttribute('href')).toBe('https://example.com/nimora')
    expect(textOnlyLink.className).toContain('focus-visible:outline-2')
    expect(textOnlyLink.className).toContain('p-3')
    expect(textOnlyLink.className).not.toContain('-m-')
  })

  it('带视频预览的项目保留弹窗触发按钮并用卡片级焦点环覆盖整卡', () => {
    render(<HomeContent data={createFixture()} />)

    const videoLink = screen.getByRole('link', { name: 'Nimora Video' })
    expect(videoLink.getAttribute('href')).toBe('https://example.com/nimora-video')
    const card = videoLink.closest('[data-id="proj-with-video"]')
    expect(card?.className).toContain('cursor-pointer')
    expect(card?.className).toContain('has-[h3_a:focus-visible]:outline-2')
  })
})
