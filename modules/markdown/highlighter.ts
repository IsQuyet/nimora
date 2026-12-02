import { createBundledHighlighter, makeSingletonHighlighter } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'

export const MARKDOWN_CODE_THEME = 'tokyo-night'

const SUPPORTED_LANGUAGE_SET = new Set<string>([
  'javascript', 'typescript', 'jsx', 'tsx', 'rust', 'shellscript', 'sql', 'json', 'yaml', 'toml',
  'markdown', 'html', 'css', 'diff', 'python', 'go', 'c', 'cpp', 'docker', 'powershell', 'java',
  'kotlin', 'swift', 'ruby', 'php', 'csharp', 'xml', 'scss', 'less', 'jsonc', 'ini', 'vue',
  'graphql', 'nginx', 'mermaid',
])

const LANGUAGE_ALIASES: Record<string, string> = {
  js: 'javascript', ts: 'typescript', rs: 'rust', sh: 'shellscript', bash: 'shellscript',
  shell: 'shellscript', py: 'python', yml: 'yaml', md: 'markdown', dockerfile: 'docker',
  kt: 'kotlin', rb: 'ruby', cs: 'csharp', 'c#': 'csharp', gql: 'graphql',
}

const languages = {
  javascript: () => import('shiki/langs/javascript.mjs'),
  typescript: () => import('shiki/langs/typescript.mjs'),
  jsx: () => import('shiki/langs/jsx.mjs'),
  tsx: () => import('shiki/langs/tsx.mjs'),
  rust: () => import('shiki/langs/rust.mjs'),
  shellscript: () => import('shiki/langs/shellscript.mjs'),
  sql: () => import('shiki/langs/sql.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  yaml: () => import('shiki/langs/yaml.mjs'),
  toml: () => import('shiki/langs/toml.mjs'),
  markdown: () => import('shiki/langs/markdown.mjs'),
  html: () => import('shiki/langs/html.mjs'),
  css: () => import('shiki/langs/css.mjs'),
  diff: () => import('shiki/langs/diff.mjs'),
  python: () => import('shiki/langs/python.mjs'),
  go: () => import('shiki/langs/go.mjs'),
  c: () => import('shiki/langs/c.mjs'),
  cpp: () => import('shiki/langs/cpp.mjs'),
  docker: () => import('shiki/langs/docker.mjs'),
  powershell: () => import('shiki/langs/powershell.mjs'),
  java: () => import('shiki/langs/java.mjs'),
  kotlin: () => import('shiki/langs/kotlin.mjs'),
  swift: () => import('shiki/langs/swift.mjs'),
  ruby: () => import('shiki/langs/ruby.mjs'),
  php: () => import('shiki/langs/php.mjs'),
  csharp: () => import('shiki/langs/csharp.mjs'),
  xml: () => import('shiki/langs/xml.mjs'),
  scss: () => import('shiki/langs/scss.mjs'),
  less: () => import('shiki/langs/less.mjs'),
  jsonc: () => import('shiki/langs/jsonc.mjs'),
  ini: () => import('shiki/langs/ini.mjs'),
  vue: () => import('shiki/langs/vue.mjs'),
  graphql: () => import('shiki/langs/graphql.mjs'),
  nginx: () => import('shiki/langs/nginx.mjs'),
  mermaid: () => import('shiki/langs/mermaid.mjs'),
}

const aliases = {
  js: 'javascript', ts: 'typescript', rs: 'rust', sh: 'shellscript', bash: 'shellscript',
  shell: 'shellscript', py: 'python', yml: 'yaml', md: 'markdown', dockerfile: 'docker',
  kt: 'kotlin', rb: 'ruby', cs: 'csharp', 'c#': 'csharp', gql: 'graphql',
} satisfies Record<string, keyof typeof languages>

const createHighlighter = createBundledHighlighter<string, string>({
  langs: languages,
  themes: {
    [MARKDOWN_CODE_THEME]: () => import('shiki/themes/tokyo-night.mjs'),
  },
  engine: () => createJavaScriptRegexEngine(),
})

const getHighlighter = makeSingletonHighlighter(createHighlighter)

export function getMarkdownHighlighter() {
  return getHighlighter({ themes: [MARKDOWN_CODE_THEME], langs: [], langAlias: aliases })
}

export type CodeHighlightToken = {
  start: number
  end: number
  color: string
}

export function resolveShikiLanguage(rawLanguage: string): string | null {
  const normalized = rawLanguage.trim().toLowerCase()
  if (!normalized) return null
  const resolved = LANGUAGE_ALIASES[normalized] ?? normalized
  return SUPPORTED_LANGUAGE_SET.has(resolved) ? resolved : null
}

/**
 * 在客户端或服务端对单个代码块进行 Shiki（tokyo-night）分词高亮。
 * 复用纯 JS 正则引擎并按需加载语言，未知语言或超长代码块安全返回 null。
 */
export async function tokenizeMarkdownCode(
  code: string,
  rawLanguage: string,
): Promise<CodeHighlightToken[] | null> {
  const lang = resolveShikiLanguage(rawLanguage)
  if (!lang) return null

  const highlighter = await getMarkdownHighlighter()
  const loaded = highlighter.getLoadedLanguages()
  if (!loaded.includes(lang)) {
    await highlighter.loadLanguage(lang as Parameters<typeof highlighter.loadLanguage>[0])
  }

  const { tokens } = highlighter.codeToTokens(code, {
    lang: lang as Parameters<typeof highlighter.codeToTokens>[1]['lang'],
    theme: MARKDOWN_CODE_THEME,
  })

  const result: CodeHighlightToken[] = []
  let offset = 0
  for (let lineIndex = 0; lineIndex < tokens.length; lineIndex += 1) {
    const lineTokens = tokens[lineIndex]
    for (const token of lineTokens) {
      const length = token.content.length
      if (token.color && length > 0) {
        result.push({ start: offset, end: offset + length, color: token.color })
      }
      offset += length
    }
    if (lineIndex < tokens.length - 1) {
      offset += 1
    }
  }
  return result
}
