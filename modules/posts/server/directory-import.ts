import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { postIdSchema, type ImportPostInput } from '../model'
import { parseMarkdownFile } from './file-format'

/** 扫描指定目录下的全部 `.md` 文件并按 front matter 解析为可发布文章集合。 */
export function readBlogMarkdownDirectory(
  directory = join(process.cwd(), 'content', 'blog'),
): ImportPostInput[] {
  const entries = readdirSync(/* turbopackIgnore: true */ directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.md'))
    .sort((left, right) => left.name.localeCompare(right.name))

  const seenIds = new Set<string>()
  const posts: ImportPostInput[] = []

  for (const entry of entries) {
    const filePath = join(/* turbopackIgnore: true */ directory, entry.name)
    const source = readFileSync(/* turbopackIgnore: true */ filePath, 'utf8')
    const parsed = parseMarkdownFile(source)
    if (!parsed.success) {
      throw new Error(`${entry.name}: ${parsed.message}`)
    }
    const id = postIdSchema.safeParse(parsed.data.id)
    if (!id.success) {
      throw new Error(`${entry.name}: Built-in blog Markdown files must include a valid UUID id in YAML front matter.`)
    }
    if (seenIds.has(id.data)) {
      throw new Error(`${entry.name}: Duplicate post id "${id.data}".`)
    }
    seenIds.add(id.data)
    posts.push({
      id: id.data,
      title: parsed.data.title,
      description: parsed.data.description,
      body: parsed.data.body,
      category: parsed.data.category,
      tags: parsed.data.tags,
      coverImage: parsed.data.coverImage,
      customPublishedAt: parsed.data.customPublishedAt,
    })
  }

  return posts
}
