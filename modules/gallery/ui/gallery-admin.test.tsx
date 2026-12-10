import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GalleryAdmin } from './gallery-admin'

const refreshMock = vi.hoisted(() => vi.fn())
const saveGalleryItemAction = vi.hoisted(() => vi.fn())
const setGalleryStatusAction = vi.hoisted(() => vi.fn())
const deleteGalleryItemAction = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ replace: vi.fn(), refresh: refreshMock }),
}))

vi.mock('../server/actions/gallery', () => ({
  saveGalleryItemAction,
  setGalleryStatusAction,
  deleteGalleryItemAction,
}))

beforeEach(() => {
  refreshMock.mockReset()
  saveGalleryItemAction.mockReset().mockResolvedValue({ status: 'success' })
  setGalleryStatusAction.mockReset().mockResolvedValue({ status: 'success' })
  deleteGalleryItemAction.mockReset().mockResolvedValue({ status: 'success' })
})

describe('画廊弹窗编辑与创建（GalleryAdmin）', () => {
  it('默认不展开内联大表单，点击 Add photo 或 Edit 后在弹窗内完成编辑保存', async () => {
    render(
      <GalleryAdmin
        items={[
          {
            id: 'gal-1',
            mediaId: 'med-1',
            title: 'Harbor Dawn',
            caption: 'Morning fog',
            location: 'Kobe',
            takenAt: '2026-10-12',
            status: 'draft',
            createdAt: '2026-10-12T00:00:00.000Z',
            updatedAt: '2026-10-12T00:00:00.000Z',
            publishedAt: null,
            media: {
              id: 'med-1',
              originalName: 'harbor.png',
              mediaType: 'image/png',
              width: 1200,
              height: 900,
            },
          },
        ]}
        assets={[
          {
            id: 'med-1',
            originalName: 'harbor.png',
            mediaType: 'image/png',
            byteSize: 1024,
            width: 1200,
            height: 900,
            sha256: '0'.repeat(64),
            state: 'ready',
            createdAt: '2026-10-12T00:00:00.000Z',
          },
        ]}
      />,
    )

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByLabelText('Title')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByRole('dialog')).toBeDefined()
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Harbor Dawn')

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Harbor Sunrise' } })
    fireEvent.click(screen.getByRole('button', { name: 'Publish photo' }))

    await waitFor(() => {
      expect(saveGalleryItemAction).toHaveBeenCalledWith({
        id: 'gal-1',
        mediaId: 'med-1',
        title: 'Harbor Sunrise',
        caption: 'Morning fog',
        location: 'Kobe',
        takenAt: '2026-10-12',
        status: 'published',
      })
    })
  })
})
