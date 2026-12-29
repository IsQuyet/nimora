import type { Route } from 'next'

// 地址由 app/ 的目录结构决定。这里的每个地址都经 Next 生成的路由类型校验，路由目录变动后不再存在的地址无法通过类型检查。
function route<T extends string>(path: Route<T>) {
  return path
}

// 正文里引用站内图片的地址以它开头，发布时据此识别媒体引用。
export const MEDIA_PATH_PREFIX = '/media/'

// 正文里引用站内文章的地址以它开头，发布时据此识别站内文章关联。
export const BLOG_PATH_PREFIX = '/blog/'

// 修订历史页上，选中修订的详情所在的页内锚点。
export const REVISION_DETAILS_ANCHOR = 'revision'

type VersionSelection = { versionId: string; baseVersionId?: string }

function versionQuery({ versionId, baseVersionId }: VersionSelection) {
  const params = new URLSearchParams({ versionId })
  if (baseVersionId !== undefined) params.set('baseVersionId', baseVersionId)
  return params.toString()
}

function searchParamsQuery(query: string, scope: 'all' | 'posts' | 'gallery') {
  const params = new URLSearchParams()
  if (query.trim()) params.set('q', query.trim())
  if (scope !== 'all') params.set('type', scope)
  const serialized = params.toString()
  return serialized ? route(`/search?${serialized}`) : route('/search')
}

export const routes = {
  home: route('/'),
  blog: route('/blog'),
  post: (id: string) => route(`${BLOG_PATH_PREFIX}${id}`),
  gallery: route('/gallery'),
  galleryItem: (id: string) => route(`/gallery/${id}`),
  search: route('/search'),
  searchWith: searchParamsQuery,
  login: route('/login'),
  sitemap: '/sitemap.xml' as const,
  searchApi: route('/api/search'),
  commentsApi: route('/api/comments'),
  devLoginApi: route('/api/auth/dev-login'),
  agentApi: route('/api/agent'),
  agentQuotaApi: route('/api/agent/quota'),
  agentConversationsApi: route('/api/agent/conversations'),
  agentConversationApi: (id: string) => route(`/api/agent/conversations/${id}`),
  media: (id: string) => route(`${MEDIA_PATH_PREFIX}${id}`),
  admin: {
    home: route('/admin'),
    posts: route('/admin/posts'),
    comments: route('/admin/comments'),
    media: route('/admin/media'),
    settings: route('/admin/settings'),
    settingsSite: route('/admin/settings/site'),
    settingsPreferences: route('/admin/settings/preferences'),
    settingsAgent: route('/admin/settings/agent'),
    settingsAccess: route('/admin/settings/access'),
    settingsSystem: route('/admin/settings/system'),
    guide: route('/admin/guide'),
    import: route('/admin/import'),
    newPost: route('/admin/posts/new'),
    newDraft: (id: string) => route(`/admin/posts/new?draft=${id}`),
    post: (id: string) => route(`/admin/posts/${id}`),
    postHistory: (id: string) => route(`/admin/posts/${id}/history`),
    /** 选中一个保留版本，并定位到它的详情。 */
    postVersion: (id: string, selection: VersionSelection) =>
      route(`/admin/posts/${id}/history?${versionQuery(selection)}#${REVISION_DETAILS_ANCHOR}`),
    postExport: (id: string) => route(`/admin/posts/${id}/export`),
    mediaUpload: route('/api/admin/media'),
    mediaPresign: route('/api/admin/media/presign'),
    mediaFinalize: route('/api/admin/media/finalize'),
    agentApi: route('/api/admin/agent'),
    agentModelsApi: route('/api/admin/agent/models'),
    agentConversationsApi: route('/api/admin/agent/conversations'),
    agentConversationApi: (id: string) => route(`/api/admin/agent/conversations/${id}`),
  },
}
