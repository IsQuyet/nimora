'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { LinkIcon, PenLineIcon, PencilIcon } from 'lucide-react'
import { MobileDockButton } from '@/components/layout/mobile-dock'
import { Button } from '@/components/ui/button'
import { TextMorph } from '@/components/motion/text-morph'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { authClient } from '@/modules/auth/client'
import { isAdminViewer, type ViewerSessionShape } from '@/modules/auth/model'

function CopyLink() {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timeout = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timeout)
  }, [copied])

  return (
    <Button
      type="button"
      variant="quiet"
      size="text"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(window.location.href)
          setCopied(true)
        } catch {
          // 剪贴板权限受限时静默降级
        }
      }}
    >
      <LinkIcon />
      <TextMorph>{copied ? t.common.copiedLink : t.common.copyLink}</TextMorph>
    </Button>
  )
}

/**
 * 文章头部元数据行右侧的管理员就地编辑入口：普通访客完全不可见。
 */
export function InlineEditHeaderButton({
  loading,
  onClick,
}: {
  loading?: boolean
  onClick: () => void
}) {
  const { t } = useI18n()
  const session = authClient.useSession()
  const isAdmin = isAdminViewer(session.data as ViewerSessionShape | null | undefined)
  if (!isAdmin) return null

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={loading}
      aria-busy={loading}
      onClick={onClick}
    >
      <PenLineIcon />
      <span>{loading ? t.editor.loadingInlineEditor : t.editor.editInline}</span>
    </Button>
  )
}

/**
 * 移动端底部 Dock 中的管理员就地编辑快捷键：普通访客不渲染。
 */
export function InlineEditDockButton({
  loading,
  onClick,
}: {
  loading?: boolean
  onClick: () => void
}) {
  const { t } = useI18n()
  const session = authClient.useSession()
  const isAdmin = isAdminViewer(session.data as ViewerSessionShape | null | undefined)
  if (!isAdmin) return null

  return (
    <MobileDockButton
      icon={<PenLineIcon />}
      label={loading ? t.editor.loadingInlineEditor : t.editor.editInline}
      iconOnly
      disabled={loading}
      onClick={onClick}
    />
  )
}

/** 针对当前文章的侧栏操作。编辑入口只在已登录管理员的浏览器里出现。 */
export function PostActions({
  postId,
  extraActions,
}: {
  postId: string
  extraActions?: ReactNode
}) {
  const { t } = useI18n()
  const session = authClient.useSession()
  const isAdmin = isAdminViewer(session.data as ViewerSessionShape | null | undefined)

  return (
    <div className="flex flex-wrap gap-x-6 gap-y-3 md:flex-col md:items-start">
      {extraActions}
      <CopyLink />
      {isAdmin && (
        <Button asChild variant="quiet" size="text">
          <Link href={routes.admin.post(postId)}>
            <PencilIcon />
            {t.blog.editThisPost}
          </Link>
        </Button>
      )}
    </div>
  )
}
