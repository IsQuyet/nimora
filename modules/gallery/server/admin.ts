import 'server-only'
import { withAdmin } from '@/modules/auth/server/admin'
import { withDatabase } from '@/lib/server/database'
import { createGalleryStore, type GalleryStore } from './store'

export function withAdminGalleryStore<T>(operation: (store: GalleryStore) => Promise<T> | T) {
  return withAdmin(() => withDatabase(database => operation(createGalleryStore(database))))
}
