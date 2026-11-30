'use client'

import {
  type ButtonHTMLAttributes,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { cn } from '@/lib/utils'

type MobileDockProps = {
  /** Dock 无障碍导航标签。 */
  label: string
  children: ReactNode
  /** 显式隐藏（如某个业务抽屉已展开或当前无需 Dock）。 */
  hidden?: boolean
  /** 向下滚动阅读时自动收起，向上滚动或回到顶部时重新出现。 */
  hideOnScrollDown?: boolean
  /** 页面内表单控件聚焦（软键盘可能弹出）时隐藏，避免遮挡输入。 */
  hideOnInputFocus?: boolean
  /** 任意 Dialog / Sheet 打开时自动退避。 */
  hideWhenDialogOpen?: boolean
  className?: string
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.closest('[data-mobile-dock]')) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return target.isContentEditable
}

function hasOpenDialog(): boolean {
  if (typeof document === 'undefined') return false
  return Boolean(
    document.querySelector(
      '[role="dialog"][data-state="open"], [data-slot="sheet-content"][data-state="open"]',
    ),
  )
}

function subscribeDialogState(onChange: () => void): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
    return () => {}
  }
  const observer = new MutationObserver(onChange)
  observer.observe(document.body, {
    subtree: true,
    attributes: true,
    childList: true,
    attributeFilter: ['data-state'],
  })
  return () => observer.disconnect()
}

/**
 * 移动端（`< md`）底部居中悬浮玻璃胶囊 Dock 容器。
 * 仅作布局原语，由具体页面按需挂载页面级高频操作（目录、评论、编辑、版本等）。
 */
export function MobileDock({
  label,
  children,
  hidden = false,
  hideOnScrollDown = true,
  hideOnInputFocus = true,
  hideWhenDialogOpen = true,
  className,
}: MobileDockProps) {
  const [scrollHidden, setScrollHidden] = useState(false)
  const [focusHidden, setFocusHidden] = useState(false)
  const lastYRef = useRef(0)

  const dialogOpen = useSyncExternalStore(
    subscribeDialogState,
    hasOpenDialog,
    () => false,
  )

  useEffect(() => {
    if (!hideOnScrollDown) return

    lastYRef.current = window.scrollY
    const handleScroll = () => {
      const y = window.scrollY
      if (y < 48) {
        setScrollHidden(false)
        lastYRef.current = y
        return
      }
      const delta = y - lastYRef.current
      if (delta > 18) {
        setScrollHidden(true)
        lastYRef.current = y
      } else if (delta < -12) {
        setScrollHidden(false)
        lastYRef.current = y
      }
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [hideOnScrollDown])

  useEffect(() => {
    if (!hideOnInputFocus) return

    const handleFocusIn = (e: FocusEvent) => {
      if (isEditableElement(e.target)) setFocusHidden(true)
    }
    const handleFocusOut = () => {
      setFocusHidden(isEditableElement(document.activeElement))
    }

    document.addEventListener('focusin', handleFocusIn)
    document.addEventListener('focusout', handleFocusOut)
    return () => {
      document.removeEventListener('focusin', handleFocusIn)
      document.removeEventListener('focusout', handleFocusOut)
    }
  }, [hideOnInputFocus])

  const suppressed =
    hidden ||
    (hideOnScrollDown && scrollHidden) ||
    (hideOnInputFocus && focusHidden) ||
    (hideWhenDialogOpen && dialogOpen)

  return (
    <div
      data-mobile-dock=""
      aria-hidden={suppressed || undefined}
      className={cn(
        'pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-3 transition-all duration-200 md:hidden',
        suppressed ? 'translate-y-4 opacity-0' : 'translate-y-0 opacity-100',
      )}
    >
      <nav
        aria-label={label}
        className={cn(
          'inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-border bg-popover/90 p-1 shadow-lg backdrop-blur-md [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          suppressed ? 'pointer-events-none' : 'pointer-events-auto',
          className,
        )}
      >
        {children}
      </nav>
    </div>
  )
}

type MobileDockButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  icon: ReactNode
  label: string
  badge?: number | string
  tone?: 'default' | 'primary' | 'active'
  /** 仅显示图标与角标（用 `aria-label` 暴露文本）。 */
  iconOnly?: boolean
}

export function MobileDockButton({
  icon,
  label,
  badge,
  tone = 'default',
  iconOnly = false,
  type = 'button',
  className,
  ...props
}: MobileDockButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cn(
        'inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors select-none outline-offset-2 outline-ring focus-visible:outline-2 disabled:pointer-events-none disabled:opacity-50',
        iconOnly ? 'min-w-10 px-2.5' : 'px-3',
        tone === 'primary' &&
          'bg-primary text-primary-foreground hover:bg-primary/90',
        tone === 'active' && 'bg-accent text-accent-foreground',
        tone === 'default' &&
          'text-foreground hover:bg-accent hover:text-accent-foreground',
        className,
      )}
      {...props}
    >
      <span aria-hidden="true" className="inline-flex shrink-0 items-center [&>svg]:size-4">
        {icon}
      </span>
      {!iconOnly && <span>{label}</span>}
      {badge !== undefined && badge !== '' && (
        <span
          className={cn(
            'rounded-full px-1.5 py-0.5 text-[10px] leading-none font-medium tabular-nums',
            tone === 'primary'
              ? 'bg-primary-foreground/20 text-primary-foreground'
              : 'bg-muted text-muted-foreground',
          )}
        >
          {badge}
        </span>
      )}
    </button>
  )
}

export function MobileDockDivider() {
  return <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-border" />
}
