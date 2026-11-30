import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const CONVENTIONAL_HEADER_RE =
  /^(feat|fix|refactor|docs|style|test|chore|perf|build|ci|revert)(\([a-z0-9][a-z0-9,._/-]*\))?!?: \S/

const AUTO_COMMIT_PREFIXES = [
  'Merge ',
  'Revert "',
  'fixup! ',
  'squash! ',
  'amend! ',
]

const SCISSORS_LINE = '# ------------------------ >8 ------------------------'

export function extractCommitHeader(rawMessage) {
  const normalized = rawMessage.replace(/\r\n/g, '\n')
  const beforeScissors = normalized.split(SCISSORS_LINE)[0] ?? ''
  const lines = beforeScissors
    .split('\n')
    .filter((line) => !line.startsWith('#'))
    .map((line) => line.trimEnd())

  return lines.find((line) => line.trim().length > 0)?.trim() ?? ''
}

export function validateCommitMessage(rawMessage) {
  const header = extractCommitHeader(rawMessage)
  if (!header) {
    return {
      ok: false,
      header,
      reason: '提交信息不能为空，请按 Conventional Commits 格式填写。',
    }
  }

  if (AUTO_COMMIT_PREFIXES.some((prefix) => header.startsWith(prefix))) {
    return { ok: true, skipped: true, header }
  }

  if (!CONVENTIONAL_HEADER_RE.test(header)) {
    return {
      ok: false,
      header,
      reason: [
        `提交标题不符合 Conventional Commits 格式：${header}`,
        '期望格式：<type>[optional scope][!]: <description>',
        '支持 type：feat | fix | refactor | docs | style | test | chore | perf | build | ci | revert',
        '示例：feat(posts): 新增文章草稿自动保存',
      ].join('\n'),
    }
  }

  return { ok: true, skipped: false, header }
}

export function runLocalExtension(msgFile, localHooksDir) {
  const mjsHook = path.join(localHooksDir, 'commit-msg.mjs')
  if (existsSync(mjsHook)) {
    execFileSync(process.execPath, [mjsHook, msgFile], { stdio: 'inherit' })
    return true
  }

  const plainHook = path.join(localHooksDir, 'commit-msg')
  if (existsSync(plainHook)) {
    execFileSync(plainHook, [msgFile], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    })
    return true
  }

  return false
}

export function runCommitMsgHook(msgFile, options = {}) {
  const rawMessage = readFileSync(msgFile, 'utf8')
  const result = validateCommitMessage(rawMessage)
  if (!result.ok) {
    return { exitCode: 1, error: result.reason }
  }

  if (result.skipped) {
    return { exitCode: 0 }
  }

  const localHooksDir =
    options.localHooksDir ??
    process.env.NIMORA_LOCAL_HOOKS_DIR ??
    path.join(os.homedir(), '.githooks-local')

  try {
    runLocalExtension(msgFile, localHooksDir)
    return { exitCode: 0 }
  } catch (error) {
    const status =
      typeof error?.status === 'number' && error.status !== 0 ? error.status : 1
    return { exitCode: status }
  }
}

const isDirectRun =
  typeof process.argv[1] === 'string' &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url

if (isDirectRun) {
  const msgFile = process.argv[2]
  if (!msgFile) {
    console.error('缺少提交信息文件路径参数。')
    process.exit(1)
  }

  const outcome = runCommitMsgHook(msgFile)
  if (outcome.error) {
    console.error(outcome.error)
  }
  process.exit(outcome.exitCode)
}
