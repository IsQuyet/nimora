import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync } from 'node:fs'
import path from 'node:path'

function isTruthyEnv(value) {
  return Boolean(value && value !== '0' && value !== 'false')
}

function main() {
  if (isTruthyEnv(process.env.CI) || isTruthyEnv(process.env.VERCEL)) {
    return
  }

  const repoRoot = process.cwd()
  if (!existsSync(path.join(repoRoot, '.git'))) {
    return
  }

  const hookFile = path.join(repoRoot, '.githooks', 'commit-msg')
  if (process.platform !== 'win32' && existsSync(hookFile)) {
    chmodSync(hookFile, 0o755)
  }

  try {
    const current = execFileSync(
      'git',
      ['config', '--local', '--get', 'core.hooksPath'],
      { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim()
    if (current === '.githooks') {
      return
    }
  } catch {
    // 未设置 core.hooksPath 时继续写入配置
  }

  try {
    execFileSync('git', ['config', '--local', 'core.hooksPath', '.githooks'], {
      cwd: repoRoot,
      stdio: 'ignore',
    })
  } catch {
    // 忽略无 git 可执行文件等受限环境
  }
}

main()
