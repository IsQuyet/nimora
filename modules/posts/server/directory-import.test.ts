// @vitest-environment node
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readBlogMarkdownDirectory } from './directory-import'

describe('仓库文章目录自动发现', () => {
  it('content/blog 下的示例文章具备合法且不重复的 front matter', () => {
    const posts = readBlogMarkdownDirectory(join(process.cwd(), 'content', 'blog'))
    expect(posts.length).toBeGreaterThanOrEqual(2)
    expect(new Set(posts.map(post => post.id)).size).toBe(posts.length)
    for (const post of posts) {
      expect(post.title.trim().length).toBeGreaterThan(0)
      expect(post.body.trim().length).toBeGreaterThan(0)
    }
  })
})
