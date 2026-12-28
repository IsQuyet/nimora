import { fireEvent, render, screen } from '@testing-library/react'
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
  it('无视频的项目整张卡片本身就是单个外部链接', () => {
    render(<HomeContent data={createFixture()} />)

    const textOnlyLink = screen.getByRole('link', { name: /Nimora PostgreSQL-backed personal publishing site\./ })
    expect(textOnlyLink.getAttribute('href')).toBe('https://example.com/nimora')
  })

  it('带视频的项目保留独立的访问链接和视频预览入口', async () => {
    render(<HomeContent data={createFixture()} />)

    const videoLink = screen.getByRole('link', { name: 'Nimora Video' })
    expect(videoLink.getAttribute('href')).toBe('https://example.com/nimora-video')
    const preview = screen.getByRole('button', { name: /Open dialog/ })
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    fireEvent.click(preview)
    expect(open).not.toHaveBeenCalled()
    const dialog = await screen.findByRole('dialog')
    expect(dialog.querySelector('video')?.getAttribute('src')).toBe('https://example.com/demo.mp4')
  })
})
