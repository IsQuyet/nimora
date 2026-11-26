import 'server-only'
import { cache } from 'react'
import { connection } from 'next/server'
import { withDatabase } from '@/lib/server/database'
import type { SearchResponse } from '../model'
import { searchSiteDatabase, type SearchQueryInput } from './search'

export { searchSiteDatabase, type SearchQueryInput }

export const searchPublicSite = cache(async (input: SearchQueryInput): Promise<SearchResponse> => {
  await connection()
  return withDatabase(database => searchSiteDatabase(database, input))
})
