import type { MetadataRoute } from 'next'
import { routes } from '@/lib/routes'
import { getSiteUrl } from '@/lib/server/site-config'

// 同一镜像可部署到不同域名，站点地图地址须取自运行环境。
export const dynamic = 'force-dynamic'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
    },
    sitemap: new URL(routes.sitemap, getSiteUrl()).href,
  }
}
