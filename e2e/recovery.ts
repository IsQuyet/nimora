import type { Page } from '@playwright/test'
import { recoveryCopySchema } from '../modules/posts/writing'

// 仅持久化、损坏数据和事务故障场景需要越过界面读取恢复记录。
export async function rawCopies(page: Page) {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('nim-writing-recovery')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      return await new Promise<unknown[]>((resolve, reject) => {
        const transaction = database.transaction('copies', 'readonly')
        const request = transaction.objectStore('copies').getAll()
        let result: unknown[] = []
        request.onsuccess = () => { result = request.result }
        transaction.oncomplete = () => resolve(result)
        transaction.onabort = () => reject(transaction.error)
      })
    } finally { database.close() }
  })
}

export async function copies(page: Page) { return recoveryCopySchema.array().parse(await rawCopies(page)) }

export async function seedRawCopy(page: Page, value: unknown) {
  await page.evaluate(async value => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('nim-writing-recovery')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction('copies', 'readwrite')
        transaction.objectStore('copies').put(value)
        transaction.oncomplete = () => resolve()
        transaction.onabort = () => reject(transaction.error)
      })
    } finally { database.close() }
  }, value)
}

export async function installRecoveryAbort(page: Page) {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function(this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
      const request = put.apply(this, args)
      if (this.transaction.db.name === 'nim-writing-recovery' && sessionStorage.getItem('nim-test-abort') === '1') {
        const transaction = this.transaction
        request.addEventListener('success', () => {
          sessionStorage.setItem('nim-test-put-succeeded', '1')
          transaction.abort()
        }, { once: true })
        transaction.addEventListener('abort', () => sessionStorage.setItem('nim-test-transaction-aborted', '1'), { once: true })
      }
      return request
    }
  })
}
