// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { extractPostLinkIds, postIdFromHref } from './links'

const POST_A = '9a4f6cd8-744f-4c2b-b45c-b9594b2be761'
const POST_B = 'c4f82e9b-6d17-4a53-8e21-9b3c4d5e6f70'
const POST_C = '8b9e6c1a-4c3b-4e92-9f41-2d8a7f5e3c10'

describe('站内文章链接解析（links.ts）', () => {
  it('仅识别合法的 /blog/<uuid> 相对路径，支持锚点与查询参数并规范化小写', () => {
    expect(postIdFromHref(`/blog/${POST_A}`)).toBe(POST_A)
    expect(postIdFromHref(`/blog/${POST_A.toUpperCase()}#section-1`)).toBe(POST_A)
    expect(postIdFromHref(`  /blog/${POST_B}?from=ref#top  `)).toBe(POST_B)

    expect(postIdFromHref(`https://example.com/blog/${POST_A}`)).toBeNull()
    expect(postIdFromHref(`//example.com/blog/${POST_A}`)).toBeNull()
    expect(postIdFromHref(`/blog/${POST_A}/edit`)).toBeNull()
    expect(postIdFromHref('/blog/not-a-uuid')).toBeNull()
    expect(postIdFromHref('/blog/')).toBeNull()
    expect(postIdFromHref(`/media/${POST_A}`)).toBeNull()
    expect(postIdFromHref('/gallery')).toBeNull()
  })

  it('按 AST 首次出现顺序去重提取，过滤自引用并忽略代码块中的示例链接', () => {
    const markdown = [
      `开头提到 [自己](/blog/${POST_A}#intro) 和 [第二篇](/blog/${POST_B})。`,
      '',
      `行内代码示例 \`[假链接](/blog/${POST_C})\` 不应被识别。`,
      '',
      '```markdown',
      `[代码块里的示例](/blog/${POST_C})`,
      '```',
      '',
      `再次提到 [第二篇锚点](/blog/${POST_B}#details) 以及 [参考式链接][guide]。`,
      `同时忽略 [无效文章](/blog/example) 和 [外部站点](https://example.com/blog/${POST_C})。`,
      '',
      `[guide]: /blog/${POST_C}?utm=doc`,
    ].join('\n')

    expect(extractPostLinkIds(markdown, POST_A)).toEqual([POST_B, POST_C])
  })
})
