import { randomUUID } from 'node:crypto'
import { mkdir, link, open, readFile, rename, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { loadEnvConfig } from '@next/env'
import { postIdSchema, type PostVisibility } from '../modules/posts/model'
import { closeDatabaseConnections, withDatabase } from '../lib/server/database'
import { decodeMarkdownBytes, exportPostMarkdown, importPostMarkdown } from '../modules/posts/server/file-exchange'
import { createPostStore } from '../modules/posts/server/store'

const usage = [
  'Usage:',
  '  post-file import <file> [--production] [--private] [--confirm-replace]',
  '  post-file export <postId> <output> [--production] [--overwrite]',
].join('\n')

type Command =
  | { kind: 'help' }
  | { kind: 'import'; input: string; visibility: PostVisibility; confirmReplace: boolean; production: boolean }
  | { kind: 'export'; id: string; output: string; overwrite: boolean; production: boolean }

function parseCommand(args: string[]): Command {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      production: { type: 'boolean' },
      private: { type: 'boolean' },
      'confirm-replace': { type: 'boolean' },
      overwrite: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help) return { kind: 'help' }

  const [command, first, second] = positionals
  const production = values.production === true || process.env.NODE_ENV === 'production'
  if (command === 'import' && positionals.length === 2 && first) {
    if (values.overwrite) {
      throw new Error(`import does not accept --overwrite.\n${usage}`)
    }
    return {
      kind: 'import',
      input: resolve(first),
      visibility: values.private ? 'private' : 'public',
      confirmReplace: values['confirm-replace'] === true,
      production,
    }
  }
  if (command === 'export' && positionals.length === 3 && first && second) {
    if (!postIdSchema.safeParse(first).success) throw new Error('Export post ID must be a valid UUID.')
    return {
      kind: 'export',
      id: first,
      output: resolve(second),
      overwrite: values.overwrite === true,
      production,
    }
  }
  throw new Error(usage)
}

async function writeExport(filename: string, source: string, overwrite: boolean) {
  const directory = dirname(filename)
  await mkdir(directory, { recursive: true })
  const temporary = join(directory, `.nimora-post-${randomUUID()}.tmp`)
  let created = false
  try {
    const file = await open(temporary, 'wx', 0o600)
    created = true
    try {
      await file.writeFile(source, 'utf8')
      await file.sync()
    } finally {
      await file.close()
    }

    if (overwrite) {
      await rename(temporary, filename)
    } else {
      await link(temporary, filename)
    }
  } finally {
    if (created) await rm(temporary, { force: true })
  }
}

async function importFile(command: Extract<Command, { kind: 'import' }>) {
  const decoded = decodeMarkdownBytes(await readFile(command.input))
  if (!decoded.success) throw new Error(decoded.message)

  const result = await withDatabase(database =>
    importPostMarkdown(createPostStore(database), decoded.source, randomUUID(), {
      visibility: command.visibility,
      confirmReplace: command.confirmReplace,
    }),
  )
  if (result.status === 'invalid') throw new Error(result.message)
  if (result.status === 'conflict') throw new Error('Import target conflicts with an existing article.')
  if (result.status === 'missing') throw new Error('Target article does not exist.')
  if (result.status === 'confirm_replace') {
    throw new Error(
      `Article ${result.postId} (${result.existingVisibility}) already exists. Re-run with --confirm-replace to overwrite.`,
    )
  }
  console.log(`[posts:file] Imported post: ${result.value.id} (${result.value.visibility})`)
}

async function exportFile(command: Extract<Command, { kind: 'export' }>) {
  const result = await withDatabase(database => exportPostMarkdown(createPostStore(database), command.id))
  if (result.status === 'missing') {
    throw new Error('Target post does not exist.')
  }
  if (result.status === 'invalid') throw new Error(result.message)
  await writeExport(command.output, result.source, command.overwrite)
  console.log(`[posts:file] Exported post: ${command.id} -> ${command.output}`)
}

async function main() {
  const command = parseCommand(process.argv.slice(2))
  if (command.kind === 'help') {
    console.log(usage)
    return
  }
  loadEnvConfig(process.cwd(), !command.production)
  try {
    if (command.kind === 'import') await importFile(command)
    else await exportFile(command)
  } finally {
    await closeDatabaseConnections()
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : '[posts:file] File operation failed.')
  process.exitCode = 1
})
