import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'

// JSX 测试默认使用浏览器环境；纯 TS 中需要 DOM 的文件可用 @vitest-environment jsdom。
const jsxTests = '**/*.{test,spec}.?(c|m){jsx,tsx}'

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  test: {
    maxWorkers: 4,
    exclude: [...configDefaults.exclude, 'e2e/**'],
    alias: { 'server-only': fileURLToPath(new URL('./test/server-only.ts', import.meta.url)) },
    projects: [
      { test: { name: 'node', environment: 'node', exclude: [jsxTests] } },
      { test: { name: 'ui', environment: 'jsdom', include: [jsxTests] } },
    ],
    setupFiles: ['./vitest.setup.ts'],
  },
})
