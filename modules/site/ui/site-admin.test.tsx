import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminHomeData } from '../home-model'
import type { SiteConfig } from '../site-model'
import { SiteAdmin } from './site-admin'

const mocks = vi.hoisted(() => ({
  saveSiteConfigAction: vi.fn(),
  importSiteConfigAction: vi.fn(),
  saveHomeConfigAction: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('../server/actions/site', () => ({
  saveSiteConfigAction: mocks.saveSiteConfigAction,
  importSiteConfigAction: mocks.importSiteConfigAction,
}))
vi.mock('../server/actions/home', () => ({
  saveHomeConfigAction: mocks.saveHomeConfigAction,
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

function makeInitialSite(): SiteConfig {
  return {
    site: { name: 'Nimora', description: 'Personal space' },
    profile: {
      name: 'Quyet',
      role: 'Engineer',
      description: 'Building tools.',
      email: 'hi@example.com',
      socialLinks: [],
    },
    projects: [
      {
        id: 'proj-a',
        name: 'Alpha',
        description: 'First project',
        link: 'https://example.com/a',
        video: '',
      },
      {
        id: 'proj-b',
        name: 'Beta',
        description: 'Second project',
        link: 'https://example.com/b',
        video: '',
      },
    ],
    workExperience: [
      {
        id: 'exp-1',
        company: 'Acme',
        title: 'Staff Engineer',
        start: '2024',
        end: 'Present',
        link: 'https://acme.example.com',
      },
    ],
  }
}

function makeInitialHome(): AdminHomeData {
  return {
    sections: [
      {
        sectionKey: 'writing',
        title: 'Recent writing',
        visible: true,
        sortOrder: 0,
        sourceMode: 'latest',
        maxItems: 4,
        maxColumns: 1,
        items: [],
      },
      {
        sectionKey: 'gallery',
        title: 'Gallery',
        visible: true,
        sortOrder: 1,
        sourceMode: 'latest',
        maxItems: 6,
        maxColumns: 3,
        items: [],
      },
      {
        sectionKey: 'projects',
        title: 'Selected projects',
        visible: true,
        sortOrder: 2,
        sourceMode: 'manual',
        maxItems: 6,
        maxColumns: 3,
        items: [
          {
            itemKind: 'project',
            itemId: 'proj-a',
            label: 'Alpha',
            subtitle: 'First project',
            visible: true,
            available: true,
          },
          {
            itemKind: 'project',
            itemId: 'proj-b',
            label: 'Beta',
            subtitle: 'Second project',
            visible: false,
            available: true,
          },
        ],
      },
      {
        sectionKey: 'experience',
        title: 'Work experience',
        visible: true,
        sortOrder: 3,
        sourceMode: 'manual',
        maxItems: 6,
        maxColumns: 2,
        items: [
          {
            itemKind: 'experience',
            itemId: 'exp-1',
            label: 'Staff Engineer · Acme',
            subtitle: '2024 - Present',
            visible: true,
            available: true,
          },
        ],
      },
    ],
    availablePosts: [],
    availableGallery: [],
  }
}

beforeEach(() => {
  mocks.saveSiteConfigAction.mockReset().mockImplementation(async (cfg: SiteConfig) => ({
    status: 'success',
    config: cfg,
  }))
  mocks.saveHomeConfigAction.mockReset().mockResolvedValue({ status: 'success' })
  mocks.importSiteConfigAction.mockReset()
  mocks.refresh.mockReset()
})

describe('站点与首页一体化设置 SiteAdmin', () => {
  it('项目与工作经历只保留唯一一份就地管理卡片，支持同处新增、编辑改 ID、调序并统一保存', async () => {
    render(<SiteAdmin initialSite={makeInitialSite()} initialHome={makeInitialHome()} />)

    // 页面里不再出现重复的「项目列表 / 工作经历」两套卡片
    expect(screen.getAllByRole('button', { name: 'Add project' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Add experience' })).toHaveLength(1)

    const projectsList = screen.getByRole('list', { name: 'projects homepage entries' })
    const initialRows = within(projectsList).getAllByRole('listitem')
    expect(initialRows).toHaveLength(2)

    // 在项目区块内直接编辑第二条并修改其 ID，保留原有隐藏状态
    fireEvent.click(within(initialRows[1]).getByRole('button', { name: 'Edit' }))
    const editDialog = screen.getByRole('dialog')
    fireEvent.change(within(editDialog).getByLabelText('ID'), {
      target: { value: 'proj-beta-v2' },
    })
    fireEvent.change(within(editDialog).getByLabelText('Name'), {
      target: { value: 'Beta v2' },
    })
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Apply' }))

    // 将 Beta v2 上移到第一位，排序同时反映在 siteConfig.projects 与 homeConfig
    const updatedRows = within(projectsList).getAllByRole('listitem')
    fireEvent.click(within(updatedRows[1]).getByRole('button', { name: 'Move Beta v2 up' }))

    // 就地新增一条项目
    fireEvent.click(screen.getByRole('button', { name: 'Add project' }))
    const addDialog = screen.getByRole('dialog')
    fireEvent.change(within(addDialog).getByLabelText('Name'), { target: { value: 'Gamma' } })
    fireEvent.change(within(addDialog).getByLabelText('Link'), {
      target: { value: 'https://example.com/gamma' },
    })
    fireEvent.click(within(addDialog).getByRole('button', { name: 'Apply' }))

    // 统一保存
    fireEvent.click(screen.getByRole('button', { name: 'Save site & homepage' }))

    await waitFor(() => expect(mocks.saveSiteConfigAction).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(mocks.saveHomeConfigAction).toHaveBeenCalledTimes(1))

    const savedSite = mocks.saveSiteConfigAction.mock.calls[0][0] as SiteConfig
    expect(savedSite.projects.map(item => item.id)).toEqual(['proj-beta-v2', 'proj-a', 'project-4'])

    const savedHome = mocks.saveHomeConfigAction.mock.calls[0][0] as {
      sections: Array<{ sectionKey: string; items: Array<{ itemId: string; visible: boolean }> }>
    }
    const savedProjectsSection = savedHome.sections.find(s => s.sectionKey === 'projects')
    expect(savedProjectsSection?.items).toEqual([
      { itemKind: 'project', itemId: 'proj-beta-v2', visible: false },
      { itemKind: 'project', itemId: 'proj-a', visible: true },
      { itemKind: 'project', itemId: 'project-4', visible: true },
    ])
  })
})
