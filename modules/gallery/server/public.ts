import 'server-only'
import { cache } from 'react'
import { connection } from 'next/server'
import { withDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { createGalleryStore } from './store'

export const getGalleryItems = cache(async () => {
  await connection()
  if (!isDatabaseConfigured()) return []
  return withDatabase(database => createGalleryStore(database).listPublished())
})

export const getGalleryItem = cache(async (id: string) => {
  await connection()
  if (!isDatabaseConfigured()) return null
  return withDatabase(database => createGalleryStore(database).getPublished(id))
})
