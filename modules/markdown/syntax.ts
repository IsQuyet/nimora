import remarkGfm from 'remark-gfm'
import type { Options as RemarkRehypeOptions } from 'remark-rehype'
import type { PluggableList } from 'unified'
import { remarkAlerts } from './alerts'

export const markdownRemarkPlugins = [remarkGfm, remarkAlerts] satisfies PluggableList
export const markdownRehypeOptions = { allowDangerousHtml: true } satisfies RemarkRehypeOptions
