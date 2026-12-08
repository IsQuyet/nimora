'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { CheckIcon, LinkIcon, PenLineIcon, PencilIcon } from 'lucide-react'
import { FloatingDockButton, FloatingDockDivider } from '@/components/layout/floating-dock'
import { Button } from '@/components/ui/button'
import { TextMorph } from '@/components/motion/text-morph'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { authClient } from '@/modules/auth/client'
import { isAdminViewer, type ViewerSessionShape } from '@/modules/auth/model'

function useCopyCurrentUrl() {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timeout = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timeout)
  }, [copied])

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
    } catch {
      // 剪贴板权限受限时静默降级
    }
  }

  return { copied, copy }
}

function CopyLink() {
  const { t } = useI18n()
  const { copied, copy } = useCopyCurrentUrl()

  return (
    <Button
      type="button"
      variant="quiet"
      size="text"
      onClick={() => void copy()}
    >
      <LinkIcon />
      <TextMorph>{copied ? t.common.copiedLink : t.common.copyLink}</TextMorph>
    </Button>
  )
}

/**
 * 移动端阅读态底部 Dock 中的「分享（复制当前文章链接）」按钮。
 */
export function CopyLinkDockButton() {
  const { t } = useI18n()
  const { copied, copy } = useCopyCurrentUrl()

  return (
    <FloatingDockButton
      icon={copied ? <CheckIcon /> : <LinkIcon />}
      label={copied ? t.blog.shareCopiedShort : t.blog.shareShort}
      tone={copied ? 'active' : 'default'}
      onClick={() => void copy()}
    />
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
 * 底部悬浮胶囊中的管理员就地编辑入口（全端统一）：普通访客完全不渲染，不留多余分隔线。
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
    <>
      <FloatingDockDivider />
      <FloatingDockButton
        icon={<PenLineIcon />}
        label={loading ? t.editor.loadingInlineEditor : t.editor.editInline}
        displayLabel={loading ? t.editor.loadingInlineEditor : t.editor.editInlineShort}
        responsiveLabel
        disabled={loading}
        aria-busy={loading}
        onClick={onClick}
      />
    </>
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
