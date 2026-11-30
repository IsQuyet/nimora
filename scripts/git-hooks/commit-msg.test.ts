// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runCommitMsgHook, validateCommitMessage } from './commit-msg.mjs'

const tempDirs: string[] = []

function makeTempDir() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'nimora-hook-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

describe('validateCommitMessage', () => {
  it('accepts language-agnostic Conventional Commits headers', () => {
    expect(validateCommitMessage('feat: add new feature').ok).toBe(true)
    expect(validateCommitMessage('feat(posts): 新增文章摘要生成').ok).toBe(true)
    expect(
      validateCommitMessage('fix(auth,agent): 加固管理后台鉴权').ok,
    ).toBe(true)
    expect(
      validateCommitMessage('feat(api)!: change response envelope').ok,
    ).toBe(true)
  })

  it('ignores git comments and scissors content when extracting header', () => {
    const raw = [
      '# comment before header',
      '',
      'docs(readme): 补充环境变量说明',
      '# Please enter the commit message',
      '# ------------------------ >8 ------------------------',
      'invalid diff body line',
    ].join('\n')

    const result = validateCommitMessage(raw)
    expect(result.ok).toBe(true)
    expect(result.header).toBe('docs(readme): 补充环境变量说明')
  })

  it('skips git auto-generated commit prefixes', () => {
    expect(validateCommitMessage("Merge branch 'main' into feat/test")).toEqual(
      { ok: true, skipped: true, header: "Merge branch 'main' into feat/test" },
    )
    expect(validateCommitMessage('Revert "feat: something"')).toEqual({
      ok: true,
      skipped: true,
      header: 'Revert "feat: something"',
    })
  })

  it('rejects non-conventional headers', () => {
    expect(validateCommitMessage('update readme').ok).toBe(false)
    expect(validateCommitMessage('unknown(posts): 未知类型').ok).toBe(false)
    expect(validateCommitMessage('feat(posts):').ok).toBe(false)
    expect(validateCommitMessage('feat(posts):no-space').ok).toBe(false)
    expect(validateCommitMessage('   \n# comment only\n').ok).toBe(false)
  })
})

describe('runCommitMsgHook', () => {
  it('passes without local extension hook', () => {
    const dir = makeTempDir()
    const msgFile = path.join(dir, 'COMMIT_EDITMSG')
    const localHooksDir = path.join(dir, 'empty-local-hooks')
    writeFileSync(msgFile, 'feat: english description passes repo hook\n')

    expect(runCommitMsgHook(msgFile, { localHooksDir })).toEqual({ exitCode: 0 })
  })

  it('runs optional local commit-msg.mjs extension and propagates failures', () => {
    const dir = makeTempDir()
    const msgFile = path.join(dir, 'COMMIT_EDITMSG')
    const localHooksDir = makeTempDir()
    writeFileSync(
      path.join(localHooksDir, 'commit-msg.mjs'),
      [
        "import { readFileSync } from 'node:fs';",
        'const text = readFileSync(process.argv[2], "utf8");',
        'if (!/\\p{Script=Han}/u.test(text)) process.exit(1);',
      ].join('\n'),
    )

    writeFileSync(msgFile, 'feat: pure english description\n')
    expect(runCommitMsgHook(msgFile, { localHooksDir }).exitCode).toBe(1)

    writeFileSync(msgFile, 'feat: 包含中文描述\n')
    expect(runCommitMsgHook(msgFile, { localHooksDir }).exitCode).toBe(0)
  })
})
