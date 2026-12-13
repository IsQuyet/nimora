'use client'

import { useState } from 'react'
import { UserRoundIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

const SIZE_CLASSES = {
  sm: 'size-6 text-[11px]',
  md: 'size-7 text-xs',
  lg: 'size-10 text-sm',
} as const

const ICON_CLASSES = {
  sm: 'size-3.5',
  md: 'size-4',
  lg: 'size-5',
} as const

function isDisplayableImageUrl(src: string | null | undefined): src is string {
  if (!src) return false
  const trimmed = src.trim()
  return trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/')
}

function getInitial(name: string | null | undefined): string | null {
  const trimmed = name?.trim()
  if (!trimmed) return null
  const first = Array.from(trimmed)[0]
  return first ? first.toUpperCase() : null
}

/**
 * 统一展示登录用户的 GitHub 真实头像；无图或加载失败时优雅降级为首字母或中性人形图标。
 */
export function UserAvatar({
  name,
  image,
  size = 'md',
  className,
}: {
  name?: string | null
  image?: string | null
  size?: keyof typeof SIZE_CLASSES
  className?: string
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const validSrc = isDisplayableImageUrl(image) ? image.trim() : null
  const showImage = Boolean(validSrc && failedSrc !== validSrc)
  const initial = getInitial(name)

  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary font-medium text-secondary-foreground select-none',
        SIZE_CLASSES[size],
        className,
      )}
    >
      {showImage && validSrc ? (
        <img
          src={validSrc}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(validSrc)}
          className="h-full w-full object-cover"
        />
      ) : initial ? (
        <span>{initial}</span>
      ) : (
        <UserRoundIcon className={ICON_CLASSES[size]} />
      )}
    </span>
  )
}
