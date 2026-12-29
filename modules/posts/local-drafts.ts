import { z } from 'zod'
import { createUuid } from '@/lib/uuid'
import {
  MAX_LOCAL_DRAFTS,
  normalizePostContent,
  postContentSchema,
  postIdSchema,
  versionIdSchema,
  type PostContent,
  type PostContentInput,
} from './model'

export const LOCAL_DRAFT_FORMAT = 'nim-local-draft/v1'
export const LOCAL_DRAFTS_DB_NAME = 'nim-local-drafts'
const LOCAL_DRAFTS_DB_VERSION = 1
const LOCAL_DRAFTS_STORE = 'drafts'

export const localDraftSchema = z
  .object({
    format: z.literal(LOCAL_DRAFT_FORMAT),
    id: z.uuid(),
    content: postContentSchema.strict(),
    /** 可选来源提示（方便默认选中 Push 目标或对比），不绑定草稿的最终用途。 */
    sourcePostId: postIdSchema.nullable(),
    sourceVersionId: versionIdSchema.nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict()

export type LocalDraft = z.infer<typeof localDraftSchema>

export type SaveLocalDraftInput = {
  id?: string | null
  content: PostContentInput
  sourcePostId?: string | null
  sourceVersionId?: string | null
  /** 当草稿箱已满 5 份时，作者显式指定要覆盖的已有草稿 ID。 */
  replaceDraftId?: string | null
}

export type SaveLocalDraftResult =
  | { status: 'saved'; draft: LocalDraft }
  | { status: 'full'; drafts: LocalDraft[] }
  | { status: 'invalid'; message: string }

export type LocalDraftStore = {
  list(): Promise<LocalDraft[]>
  get(id: string): Promise<LocalDraft | null>
  save(input: SaveLocalDraftInput): Promise<SaveLocalDraftResult>
  remove(id: string): Promise<void>
  close(): void
}

function sortByUpdatedDesc(drafts: LocalDraft[]): LocalDraft[] {
  return [...drafts].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
}

function validateSaveContent(input: PostContentInput):
  | { ok: true; content: PostContent }
  | { ok: false; message: string } {
  const parsed = postContentSchema.safeParse(normalizePostContent(input))
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? 'Enter a valid article before saving.' }
  }
  return { ok: true, content: parsed.data }
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Local draft request failed.'))
  })
}

function waitTransaction(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('Local draft transaction aborted.'))
    transaction.onerror = () => reject(transaction.error ?? new Error('Local draft transaction failed.'))
  })
}

function openDraftsDb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(LOCAL_DRAFTS_DB_NAME, LOCAL_DRAFTS_DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(LOCAL_DRAFTS_STORE)) {
        db.createObjectStore(LOCAL_DRAFTS_STORE, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Could not open local draft store.'))
    request.onblocked = () => reject(new Error('Local draft store is blocked by another tab.'))
  })
}

/** 浏览器 IndexedDB 全局本地草稿箱：全设备共享，最多保存 5 份独立完整文章，绝不自动淘汰。 */
export function createIndexedDbLocalDraftStore(
  factory: IDBFactory | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB,
): LocalDraftStore {
  let dbPromise: Promise<IDBDatabase> | null = null

  async function db(): Promise<IDBDatabase> {
    if (!factory) throw new Error('Local draft storage is unavailable in this browser.')
    if (!dbPromise) {
      dbPromise = openDraftsDb(factory).catch(error => {
        dbPromise = null
        throw error
      })
    }
    return dbPromise
  }

  async function list(): Promise<LocalDraft[]> {
    const database = await db()
    const tx = database.transaction(LOCAL_DRAFTS_STORE, 'readonly')
    const raw = await requestResult(tx.objectStore(LOCAL_DRAFTS_STORE).getAll())
    await waitTransaction(tx)
    const drafts: LocalDraft[] = []
    for (const item of raw) {
      const parsed = localDraftSchema.safeParse(item)
      if (parsed.success) drafts.push(parsed.data)
    }
    return sortByUpdatedDesc(drafts)
  }

  async function get(id: string): Promise<LocalDraft | null> {
    const database = await db()
    const tx = database.transaction(LOCAL_DRAFTS_STORE, 'readonly')
    const raw = await requestResult(tx.objectStore(LOCAL_DRAFTS_STORE).get(id))
    await waitTransaction(tx)
    const parsed = localDraftSchema.safeParse(raw)
    return parsed.success ? parsed.data : null
  }

  async function save(input: SaveLocalDraftInput): Promise<SaveLocalDraftResult> {
    const checked = validateSaveContent(input.content)
    if (!checked.ok) return { status: 'invalid', message: checked.message }

    const database = await db()
    const tx = database.transaction(LOCAL_DRAFTS_STORE, 'readwrite')
    const store = tx.objectStore(LOCAL_DRAFTS_STORE)
    const rawAll = await requestResult(store.getAll())
    const existingList: LocalDraft[] = []
    for (const item of rawAll) {
      const parsed = localDraftSchema.safeParse(item)
      if (parsed.success) existingList.push(parsed.data)
    }

    const now = new Date().toISOString()
    const targetId = input.replaceDraftId ?? input.id ?? null
    const existing = targetId ? existingList.find(item => item.id === targetId) ?? null : null

    if (!existing && existingList.length >= MAX_LOCAL_DRAFTS) {
      await waitTransaction(tx)
      return { status: 'full', drafts: sortByUpdatedDesc(existingList) }
    }

    const nextDraft: LocalDraft = {
      format: LOCAL_DRAFT_FORMAT,
      id: existing?.id ?? input.id ?? createUuid(),
      content: checked.content,
      sourcePostId: input.sourcePostId ?? existing?.sourcePostId ?? null,
      sourceVersionId: input.sourceVersionId ?? existing?.sourceVersionId ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }

    await requestResult(store.put(nextDraft))
    await waitTransaction(tx)
    return { status: 'saved', draft: nextDraft }
  }

  async function remove(id: string): Promise<void> {
    const database = await db()
    const tx = database.transaction(LOCAL_DRAFTS_STORE, 'readwrite')
    await requestResult(tx.objectStore(LOCAL_DRAFTS_STORE).delete(id))
    await waitTransaction(tx)
  }

  function close(): void {
    const pending = dbPromise
    dbPromise = null
    if (pending) {
      void pending.then(database => database.close()).catch(() => {})
    }
  }

  return { list, get, save, remove, close }
}

/** 纯内存实现，用于测试与无 IndexedDB 环境的降级。 */
export function createMemoryLocalDraftStore(initial: LocalDraft[] = []): LocalDraftStore {
  const map = new Map<string, LocalDraft>(initial.map(item => [item.id, item]))

  return {
    async list() {
      return sortByUpdatedDesc(Array.from(map.values()))
    },
    async get(id) {
      return map.get(id) ?? null
    },
    async save(input) {
      const checked = validateSaveContent(input.content)
      if (!checked.ok) return { status: 'invalid', message: checked.message }

      const targetId = input.replaceDraftId ?? input.id ?? null
      const existing = targetId ? map.get(targetId) ?? null : null
      if (!existing && map.size >= MAX_LOCAL_DRAFTS) {
        return { status: 'full', drafts: sortByUpdatedDesc(Array.from(map.values())) }
      }
      const now = new Date().toISOString()
      const next: LocalDraft = {
        format: LOCAL_DRAFT_FORMAT,
        id: existing?.id ?? input.id ?? createUuid(),
        content: checked.content,
        sourcePostId: input.sourcePostId ?? existing?.sourcePostId ?? null,
        sourceVersionId: input.sourceVersionId ?? existing?.sourceVersionId ?? null,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      }
      map.set(next.id, next)
      return { status: 'saved', draft: next }
    },
    async remove(id) {
      map.delete(id)
    },
    close() {},
  }
}
