import type { MetadataRoute } from 'next'
import { routes } from '@/lib/routes'
import { getSiteUrl } from '@/lib/server/site-config'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
    },
    sitemap: new URL(routes.sitemap, getSiteUrl()).href,
  }
}
