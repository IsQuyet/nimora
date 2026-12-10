import { readdirSync } from 'node:fs'
import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'
import prettier from 'eslint-config-prettier/flat'

// 模块按层排列，后面的层可以引用前面的层，同层之间互不引用。新增模块时在这里登记。
const moduleTiers = [['auth', 'markdown'], ['preferences'], ['media'], ['posts', 'gallery'], ['search', 'comments', 'media-library'], ['site'], ['agent', 'llm'], ['system', 'access', 'agent-policy']]

const moduleNames = moduleTiers.flat()
const unlisted = readdirSync(new URL('./modules', import.meta.url), { withFileTypes: true })
  .filter(entry => entry.isDirectory() && !moduleNames.includes(entry.name))
  .map(entry => entry.name)
if (unlisted.length > 0) {
  throw new Error(`modules/ 下的 ${unlisted.join('、')} 还没有登记到 eslint.config.mjs 的 moduleTiers。`)
}

const tests = ['**/*.test.ts', '**/*.test.tsx']

// server/ 目录只在服务器运行。其余代码可能进入浏览器，只能经 server/actions/ 调用服务器。
const serverOnly = {
  regex: '(^|/)server/(?!actions/)',
  message: '这里的代码可能进入浏览器，不能引用 server/ 下的实现。需要调用服务器时使用 server/actions/。',
}

// 跨越目录边界的引用统一写成 @/ 路径，下面按路径判断方向的规则才不会被相对路径绕过。
const crossBoundary = {
  regex: `^(\\.\\./)+(${['app', 'components', 'hooks', 'lib', 'modules', ...moduleNames].join('|')})/`,
  message: '跨模块或跨顶层目录的引用使用 @/ 路径。',
}

function outside(allowedModules) {
  const forbidden = ['app', ...moduleNames.filter(name => !allowedModules.includes(name)).map(name => `modules/${name}`)]
  return {
    regex: `^@/(${forbidden.join('|')})(/|$)`,
    message: '依赖方向是 lib、components → modules（按 moduleTiers 的层）→ app，这里引用了自己之上或同层的代码。',
  }
}

function restrictImports(files, ignores, patterns) {
  return {
    files,
    ignores: [...tests, ...ignores],
    rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns }] },
  }
}

const motionInUi = {
  regex: '^motion(/|$)',
  message: 'Motion 动效原语应放在 components/motion/，不要混入 shadcn 托管目录 components/ui/。',
}

// 同一条规则在多个配置块里后者覆盖前者，所以每类文件只落在一个块里，块内列全它要遵守的限制。
const boundaries = [
  restrictImports(['app/**'], [], [crossBoundary]),
  restrictImports(['lib/server/**'], [], [crossBoundary, outside([])]),
  restrictImports(['components/ui/**'], [], [crossBoundary, outside([]), serverOnly, motionInUi]),
  restrictImports(['lib/**', 'components/**', 'hooks/**'], ['lib/server/**', 'components/ui/**'], [crossBoundary, outside([]), serverOnly]),
  ...moduleTiers.flatMap((tier, index) => tier.flatMap(name => {
    const direction = outside([name, ...moduleTiers.slice(0, index).flat()])
    return [
      restrictImports([`modules/${name}/server/**`], [], [crossBoundary, direction]),
      restrictImports([`modules/${name}/**`], [`modules/${name}/server/**`], [crossBoundary, direction, serverOnly]),
    ]
  })),
]

// 界面颜色只用 app/globals.css 里按用途命名的角色（bg-background、text-muted-foreground 等），明暗取值在那里统一给出。
const paletteColor = '(?:^|[\\s:!])(?:bg|text|border|ring|outline|divide|fill|stroke|from|via|to|decoration|shadow|accent|caret|placeholder)-'
  + '(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\\d{2,3}|white|black)(?![\\w-])'
const paletteMessage = '这里直接写了色板颜色。改用 app/globals.css 定义的语义颜色，需要新的用途时先在那里增加角色。'
const paletteSelectors = [
  { selector: `Literal[value=/${paletteColor}/]`, message: paletteMessage },
  { selector: `TemplateElement[value.raw=/${paletteColor}/]`, message: paletteMessage },
]

// 结构性一致性静态防线（零误报硬约束，不覆盖 semanticColors）
const nativeSelectSelector = {
  selector: 'JSXOpeningElement[name.name="select"]',
  message: '禁止直接写原生 <select>，统一使用 @/components/ui/select。',
}
const browserDialogSelector = {
  selector: 'CallExpression[callee.type="MemberExpression"][callee.object.name="window"][callee.property.name=/^(confirm|alert|prompt)$/]',
  message: '禁止调用原生 window.confirm / alert / prompt，改用 AlertDialog 或 Sonner Toast。',
}
const inlineLocaleBranchSelector = {
  selector: 'BinaryExpression[left.name="locale"][right.value=/^(zh|en)$/]',
  message: '禁止在 UI 组件中用 locale === "zh"/"en" 硬编码双语文案，请统一收入 lib/i18n/messages/。',
}
const wildCustomEventSelector = {
  selector: 'NewExpression[callee.name="CustomEvent"][arguments.0.value=/^nimora:/]',
  message: '禁止在业务代码中硬编码 "nimora:*" 自定义事件，请统一收口到 lib/writing-context-bridge.ts 或对应 lib/ 模块。',
}
const zodParseInActionsSelector = {
  selector: 'CallExpression[callee.type="MemberExpression"][callee.property.name="parse"][callee.object.name!=/^(JSON|Date|URL|Number|Int|BigInt)$/]',
  message: 'Server Action 中禁止直接调用 .parse()，请改用 .safeParse() 或显式 UserFacingError，避免 ZodError JSON 直漏前端。',
}
const rawDatabaseExecuteSelectors = [
  {
    selector: 'CallExpression[callee.type="MemberExpression"][callee.property.name="execute"][callee.object.name=/^(?:db|database|tx|transaction)$/i]',
    message: '禁止调用裸 SQL database.execute() 绕过 Drizzle 强类型 Schema，请改用 Drizzle 类型安全查询。',
  },
  {
    selector: 'CallExpression[callee.type="MemberExpression"][callee.property.name="execute"][arguments.0.type="TaggedTemplateExpression"][arguments.0.tag.name="sql"]',
    message: '禁止调用裸 SQL .execute(sql`...`) 绕过 Drizzle 强类型 Schema，请改用 Drizzle 类型安全查询。',
  },
]

// 与 boundaries 同理，按互斥文件块组合 no-restricted-syntax，确保每类文件只落在一个块内不互相覆盖。
const syntaxGuards = [
  {
    files: ['components/**', 'modules/*/ui/**'],
    ignores: tests,
    rules: {
      'no-restricted-syntax': [
        'error',
        ...paletteSelectors,
        nativeSelectSelector,
        browserDialogSelector,
        inlineLocaleBranchSelector,
        wildCustomEventSelector,
      ],
    },
  },
  {
    files: ['app/**', 'hooks/**'],
    ignores: tests,
    rules: {
      'no-restricted-syntax': [
        'error',
        ...paletteSelectors,
        nativeSelectSelector,
        browserDialogSelector,
        wildCustomEventSelector,
        ...rawDatabaseExecuteSelectors,
      ],
    },
  },
  {
    files: ['lib/**'],
    ignores: tests,
    rules: {
      'no-restricted-syntax': ['error', ...rawDatabaseExecuteSelectors],
    },
  },
  {
    files: ['modules/*/server/actions/**'],
    ignores: tests,
    rules: {
      'no-restricted-syntax': ['error', ...paletteSelectors, zodParseInActionsSelector, ...rawDatabaseExecuteSelectors],
    },
  },
  {
    files: ['modules/**'],
    ignores: [...tests, 'modules/*/ui/**', 'modules/*/server/actions/**'],
    rules: {
      'no-restricted-syntax': ['error', ...paletteSelectors, ...rawDatabaseExecuteSelectors],
    },
  },
]

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  ...boundaries,
  ...syntaxGuards,
  {
    // 站内存在任意外链封面、Markdown 配图及智能体 blob:/data: 附件预览，不强制统一改用 Next <Image />。
    rules: {
      '@next/next/no-img-element': 'off',
    },
  },
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts', 'playwright-report/**', 'test-results/**']),
])
