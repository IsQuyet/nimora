import type { ProfileInfo, SiteConfig, SiteInfo } from './site-model'

/** 数据库尚未配置或尚未初始化站点配置时的最小中立兜底值；实际示例数据位于 `content/site.json`。 */
export const DEFAULT_SITE: SiteInfo = {
  name: 'Nimora',
  description: 'A personal website and publishing space.',
}

export const DEFAULT_PROFILE: ProfileInfo = {
  name: 'Nimora',
  role: '',
  description: '',
  email: '',
  socialLinks: [],
}

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  site: DEFAULT_SITE,
  profile: DEFAULT_PROFILE,
  projects: [],
  workExperience: [],
}
