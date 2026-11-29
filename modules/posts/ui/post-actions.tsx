'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { LinkIcon, PenLineIcon, PencilIcon } from 'lucide-react'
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

/** 针对当前文章的操作。编辑入口只在已登录管理员的浏览器里出现。 */
export function PostActions({
  postId,
  onEnterInlineEdit,
}: {
  postId: string
  onEnterInlineEdit?: () => void
}) {
  const { t } = useI18n()
  const session = authClient.useSession()
  const isAdmin = isAdminViewer(session.data as ViewerSessionShape | null | undefined)

  return (
    <div className="flex flex-wrap gap-x-6 gap-y-3 md:flex-col md:items-start">
      <CopyLink />
      {isAdmin && onEnterInlineEdit && (
        <Button type="button" variant="quiet" size="text" onClick={onEnterInlineEdit}>
          <PenLineIcon />
          {t.editor.editInline}
        </Button>
      )}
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
