import { describe, expect, it } from 'vitest'
import { formatSiteConfigIssue, nextCopyEntryId, projectEntrySchema, siteConfigInputSchema } from './site-model'

describe('nextCopyEntryId', () => {
  it('在首次复制时附加 -copy 后缀并保持合法字符与唯一性', () => {
    const existing = new Set(['nimora', 'exp-1'])
    const copied = nextCopyEntryId('nimora', 'project', existing)
    expect(copied).toBe('nimora-copy')
    expect(
      projectEntrySchema.safeParse({
        id: copied,
        name: 'Nimora',
        description: '',
        link: 'https://example.com',
        video: '',
      }).success,
    ).toBe(true)
  })

  it('连续复制副本条目时递增编号而非叠加 -copy-copy', () => {
    const existing = new Set(['nimora', 'nimora-copy', 'nimora-copy-2'])
    expect(nextCopyEntryId('nimora-copy', 'project', existing)).toBe('nimora-copy-3')
    expect(nextCopyEntryId('nimora-copy-2', 'project', existing)).toBe('nimora-copy-3')
  })

  it('源 ID 含非法字符或超长时自动清洗并截断在 100 字符以内', () => {
    expect(nextCopyEntryId('   ', 'experience', new Set())).toBe('experience-copy')
    expect(nextCopyEntryId('中文项目', 'project', new Set())).toBe('project-copy')

    const longId = 'a'.repeat(100)
    const copied = nextCopyEntryId(longId, 'project', new Set([longId]))
    expect(copied.length).toBeLessThanOrEqual(100)
    expect(copied.endsWith('-copy')).toBe(true)
  })
})

describe('formatSiteConfigIssue', () => {
  it('在项目、经历或社交链接校验失败时附带条目序号前缀', () => {
    const parsed = siteConfigInputSchema.safeParse({
      site: { name: 'Nimora', description: '' },
      profile: {
        name: 'Quiet',
        role: '',
        description: '',
        email: '',
        socialLinks: [{ label: 'GitHub', link: 'https://github.com/test' }],
      },
      projects: [
        { id: 'p1', name: 'P1', description: '', link: 'https://example.com', video: '' },
        { id: 'p2', name: 'P2', description: '', link: '', video: '' },
      ],
      workExperience: [],
    })

    expect(parsed.success).toBe(false)
    if (!parsed.success) {
      expect(formatSiteConfigIssue(parsed.error.issues[0], 'fallback')).toBe(
        'Project #2: Enter a link URL.',
      )
    }
  })
})
