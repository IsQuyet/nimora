import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, vi } from 'vitest'

// 物理隔离单元测试与本地开发 .data 目录，避免未显式 mock 数据库的测试（如 getRequestLocale）
// 在 4 个 Vitest 并发 worker 与运行中的 next dev 之间双进程抢占同一 PGlite 目录导致 WAL 损坏。
if (!process.env.DATA_DIR) {
  process.env.DATA_DIR = join(tmpdir(), 'nimora-vitest-isolated-data')
}

if (typeof document !== 'undefined') {
  const { cleanup } = await import('@testing-library/react')
  afterEach(cleanup)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

  // jsdom 不做版面计算，也没有实现滚动与 ResizeObserver。
  Element.prototype.scrollIntoView = () => {}
  globalThis.ResizeObserver ??= class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})
