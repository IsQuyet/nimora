'use client'

import type { ReactNode, Ref } from 'react'
import Link from 'next/link'
import { ChevronLeftIcon, PencilIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatDate, useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { isValidCoverImage, type PostContent } from '../model'

/** 公开文章和写作台共用内容排版，编辑入口只覆盖在对应内容上。 */
export function ArticleHeader({ headerRef, content, date, inline, onEdit }: {
  headerRef: Ref<HTMLElement>
  content: PostContent
  date: string | null
  inline: boolean
  onEdit?: () => void
}) {
  const { locale, t } = useI18n()
  function editButton(label: string) {
    return onEdit && (
      <button type="button" aria-label={label} onClick={onEdit}
        className="group absolute inset-0 cursor-pointer rounded-md hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-ring">
        <PencilIcon aria-hidden="true" className="absolute top-1/2 -right-5 hidden size-3.5 -translate-y-1/2 opacity-0 group-hover:opacity-70 sm:block" />
      </button>
    )
  }
  function badge(value: string, text: ReactNode, variant: 'secondary' | 'outline') {
    const child = onEdit ? <button type="button" onClick={onEdit}>{text}</button>
      : inline ? <Link href={routes.searchWith(value, 'posts')}>{text}</Link> : <span>{text}</span>
    return <Badge asChild variant={variant} className="font-normal hover:bg-accent hover:text-accent-foreground">{child}</Badge>
  }
  return (
    <header ref={headerRef} className="mb-8 space-y-3 border-b border-border/60 pb-6">
      {inline && (
        <Button asChild variant="quiet" size="text" className="flex w-fit gap-0.5">
          <Link href={routes.blog}><ChevronLeftIcon className="-ml-1" aria-hidden="true" />{t.nav.writing}</Link>
        </Button>
      )}
      <div className="flex min-h-8 flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {date && <time dateTime={date}>{formatDate(date, locale, 'long')}</time>}
        {date && content.category && <span aria-hidden="true">·</span>}
        {content.category && badge(content.category, content.category, 'outline')}
      </div>
      <h1 className="relative w-fit max-w-full text-2xl font-medium leading-snug">
        {content.title || t.editor.titlePlaceholder}
        {editButton(content.title || t.editor.titlePlaceholder)}
      </h1>
      {content.tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {content.tags.map(tag => <li key={tag}>{badge(tag, `#${tag}`, 'secondary')}</li>)}
        </ul>
      )}
      {content.description && (
        <p className="relative text-muted-foreground">{content.description}{editButton(content.description)}</p>
      )}
      {content.coverImage && isValidCoverImage(content.coverImage) && (
        <div className="relative mt-2 overflow-hidden rounded-xl border border-border bg-muted">
          <img src={content.coverImage} alt={content.title} className="max-h-96 w-full object-cover" />
          {editButton(t.posts.coverImageLabel)}
        </div>
      )}
    </header>
  )
}
