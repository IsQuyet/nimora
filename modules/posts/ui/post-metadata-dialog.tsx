'use client'

import { CheckIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import type { PostContent } from '../model'
import { PostMetadataForm } from './post-metadata-form'

type PostMetadataDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  prefix: string
  value: PostContent
  onChange: (patch: Partial<PostContent>) => void
}

/**
 * 文章元数据弹窗：收纳摘要、分类、标签、封面图与自定义发布时间，保持主写作画布与阅读页完全一致且零垂直撑开。
 */
export function PostMetadataDialog({
  open,
  onOpenChange,
  prefix,
  value,
  onChange,
}: PostMetadataDialogProps) {
  const { t } = useI18n()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t.posts.metadataHeading}</DialogTitle>
          <DialogDescription>{t.posts.metadataDesc}</DialogDescription>
        </DialogHeader>
        <PostMetadataForm prefix={prefix} value={value} onChange={onChange} />
        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            <CheckIcon />
            {t.editor.doneEditing}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
