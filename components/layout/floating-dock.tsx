'use client'

import {
  forwardRef,
  type ButtonHTMLAttributes,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useIsDesktop } from '@/hooks/useViewport'
import { cn } from '@/lib/utils'

type FloatingDockProps = {
  /** Dock 无障碍导航标签。 */
  label: string
  children: ReactNode
  /** 展示断点：`all` 为全端统一悬浮胶囊（默认），`mobile` 仅窄屏（`< md`）显示。 */
  visibility?: 'all' | 'mobile'
  /** 显式隐藏（如某个业务抽屉已展开或当前无需 Dock）。 */
  hidden?: boolean
  /**
   * 可选状态条插槽：
   * - 桌面端（`>= md`）无缝内嵌在同一悬浮胶囊行内；
   * - 移动端（`< md`）需要展示时自动悬浮于主胶囊正上方，不挤压主操作栏也不复制 DOM 节点。
   */
  status?: ReactNode
  className?: string
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.closest('[data-floating-dock]')) return false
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

let editableFocusSnapshot = false
const editableFocusListeners = new Set<() => void>()
let editableFocusListening = false

function notifyEditableFocus(next: boolean) {
  if (editableFocusSnapshot === next) return
  editableFocusSnapshot = next
  for (const listener of editableFocusListeners) {
    listener()
  }
}

function handleGlobalFocusIn(event: FocusEvent) {
  notifyEditableFocus(isEditableElement(event.target))
}

function handleGlobalFocusOut(event: FocusEvent) {
  // 浏览器触发 focusout 时 document.activeElement 往往仍指向旧元素，
  // 因此优先依据标准 event.relatedTarget 立即判定新焦点，再在微任务里以最终 activeElement 兜底校对。
  notifyEditableFocus(isEditableElement(event.relatedTarget))
  queueMicrotask(() => {
    if (typeof document === 'undefined' || !editableFocusListening) return
    notifyEditableFocus(isEditableElement(document.activeElement))
  })
}

function getEditableFocusSnapshot(): boolean {
  if (typeof document === 'undefined') return false
  if (!editableFocusListening) {
    return isEditableElement(document.activeElement)
  }
  return editableFocusSnapshot
}

function subscribeEditableFocus(onChange: () => void): () => void {
  if (typeof document === 'undefined') return () => {}
  editableFocusListeners.add(onChange)
  if (!editableFocusListening) {
    editableFocusListening = true
    editableFocusSnapshot = isEditableElement(document.activeElement)
    document.addEventListener('focusin', handleGlobalFocusIn)
    document.addEventListener('focusout', handleGlobalFocusOut)
  }
  return () => {
    editableFocusListeners.delete(onChange)
    if (editableFocusListeners.size === 0 && editableFocusListening) {
      editableFocusListening = false
      document.removeEventListener('focusin', handleGlobalFocusIn)
      document.removeEventListener('focusout', handleGlobalFocusOut)
    }
  }
}

/**
 * 全站统一底部居中悬浮玻璃胶囊原语（阅读、就地编辑、后台编辑与移动端历史对比共享唯一契约）：
 * - 桌面端（`>= md`）：常驻清晰，不因滚动或正文输入聚焦而隐藏；
 * - 移动端（`< md`）：向下滚动浏览自动收起（上滑/回顶/滚底浮现），聚焦任意输入框或正文编辑器时自动退避让位给软键盘与格式条；
 * - 滚动收起与输入聚焦退避完全正交，互不改写对方状态；全端任意 Dialog / Sheet 打开时自动退避。
 */
export function FloatingDock({
  label,
  children,
  visibility = 'all',
  hidden = false,
  status,
  className,
}: FloatingDockProps) {
  const [scrollHidden, setScrollHidden] = useState(false)
  const lastYRef = useRef(0)

  const isMobileViewport = !useIsDesktop()

  const editableFocused = useSyncExternalStore(
    subscribeEditableFocus,
    getEditableFocusSnapshot,
    () => false,
  )

  const dialogOpen = useSyncExternalStore(
    subscribeDialogState,
    hasOpenDialog,
    () => false,
  )

  useEffect(() => {
    if (!isMobileViewport) return

    lastYRef.current = window.scrollY
    const handleScroll = () => {
      const y = window.scrollY
      const nearBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 72
      if (y < 48 || nearBottom) {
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
    return () => {
      window.removeEventListener('scroll', handleScroll)
    }
  }, [isMobileViewport])

  const suppressed =
    hidden ||
    dialogOpen ||
    (isMobileViewport && (scrollHidden || editableFocused))

  return (
    <div
      data-floating-dock=""
      aria-hidden={suppressed || undefined}
      className={cn(
        'pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-3 transition-all duration-200',
        visibility === 'mobile' ? 'md:hidden' : 'md:bottom-5',
        suppressed ? 'translate-y-4 opacity-0' : 'translate-y-0 opacity-100',
      )}
    >
      <nav
        aria-label={label}
        className={cn(
          'pointer-events-none inline-flex max-w-full flex-col items-center gap-2 transition-opacity duration-200 md:flex-row md:gap-0.5 md:rounded-full md:border md:border-border md:bg-popover/90 md:p-1 md:shadow-lg md:backdrop-blur-md',
          suppressed ? 'md:pointer-events-none' : 'md:pointer-events-auto',
          className,
        )}
      >
        <div
          className={cn(
            'inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-border bg-popover/90 p-1 shadow-lg backdrop-blur-md [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:contents',
            suppressed ? 'pointer-events-none' : 'pointer-events-auto',
          )}
        >
          {children}
        </div>
        {status && (
          <div className={cn('order-first md:order-none md:contents', suppressed ? 'pointer-events-none' : 'pointer-events-auto')}>
            {status}
          </div>
        )}
      </nav>
    </div>
  )
}

type FloatingDockButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  icon: ReactNode
  label: string
  /** 可选的简短展示文字，省略时直接显示 `label`；无障碍 `aria-label` 始终取 `label`。 */
  displayLabel?: string
  badge?: number | string
  tone?: 'default' | 'primary' | 'active'
  /** 仅显示图标与角标（用 `aria-label` 暴露文本）。 */
  iconOnly?: boolean
  /** 窄屏（`< sm`）仅展示图标，宽屏（`>= sm`）同时展示文字标签。 */
  responsiveLabel?: boolean
}

export const FloatingDockButton = forwardRef<HTMLButtonElement, FloatingDockButtonProps>(function FloatingDockButton(
  {
    icon,
    label,
    displayLabel,
    badge,
    tone = 'default',
    iconOnly = false,
    responsiveLabel = false,
    type = 'button',
    className,
    ...props
  },
  ref,
) {
  const visibleText = displayLabel ?? label
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      className={cn(
        'inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors select-none outline-offset-2 outline-ring focus-visible:outline-2 disabled:pointer-events-none disabled:opacity-50 md:min-h-9',
        iconOnly
          ? 'min-w-10 px-2.5 md:min-w-9 md:px-2'
          : responsiveLabel
            ? 'min-w-10 px-2.5 sm:px-3 md:min-w-9'
            : 'px-3',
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
      {!iconOnly && (
        <span className={responsiveLabel ? 'hidden sm:inline' : undefined}>
          {visibleText}
        </span>
      )}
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
})

export function FloatingDockDivider({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('mx-0.5 h-4 w-px shrink-0 bg-border', className)} />
}

export type FloatingDockSegmentOption<T extends string> = {
  value: T
  label: string
  icon?: ReactNode
  responsiveLabel?: boolean
}

type FloatingDockSegmentProps<T extends string> = {
  label: string
  value: T
  onValueChange: (value: T) => void
  options: ReadonlyArray<FloatingDockSegmentOption<T>>
  className?: string
}

/** 悬浮胶囊内嵌分段切换原语（如 源码 / 预览 / 可视化），沿用胶囊圆角与触控热区体系。 */
export function FloatingDockSegment<T extends string>({
  label,
  value,
  onValueChange,
  options,
  className,
}: FloatingDockSegmentProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 rounded-full bg-muted/80 p-0.5 dark:border dark:border-border/60 dark:bg-background/80',
        className,
      )}
    >
      {options.map(option => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            aria-label={option.label}
            onClick={() => onValueChange(option.value)}
            className={cn(
              'inline-flex min-h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap transition-colors select-none outline-offset-2 outline-ring focus-visible:outline-2 md:min-h-8',
              active
                ? 'bg-background text-foreground shadow-xs hover:bg-accent hover:text-accent-foreground dark:bg-secondary dark:shadow-sm dark:hover:bg-accent'
                : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
            )}
          >
            {option.icon && (
              <span aria-hidden="true" className="inline-flex shrink-0 items-center [&>svg]:size-3.5">
                {option.icon}
              </span>
            )}
            <span className={option.responsiveLabel ? 'hidden sm:inline' : undefined}>
              {option.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}

type FloatingDockStatusProps = {
  label: string
  text: string
  title?: string
  tone?: 'neutral' | 'active' | 'busy' | 'error'
  liveRole?: 'status'
  onClick?: () => void
  className?: string
}

/** 悬浮胶囊内的紧凑语义状态指示原语（单点 + 截断短文案，悬停看完整详情，可点击打开详情抽屉）。 */
export function FloatingDockStatus({
  label,
  text,
  title,
  tone = 'neutral',
  liveRole,
  onClick,
  className,
}: FloatingDockStatusProps) {
  const dotClass = cn(
    'size-1.5 shrink-0 rounded-full',
    tone === 'error' && 'bg-destructive',
    tone === 'busy' && 'animate-pulse bg-primary',
    tone === 'active' && 'bg-primary',
    tone === 'neutral' && 'bg-muted-foreground/70',
  )

  const content = (
    <>
      <span aria-hidden="true" className={dotClass} />
      <span role={liveRole} className="truncate">
        {text}
      </span>
    </>
  )

  const sharedClass = cn(
    'inline-flex min-h-9 max-w-44 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground',
    className,
  )

  if (onClick) {
    return (
      <button
        type="button"
        aria-label={label}
        title={title ?? text}
        onClick={onClick}
        className={cn(
          sharedClass,
          'cursor-pointer transition-colors outline-offset-2 outline-ring hover:bg-accent hover:text-foreground focus-visible:outline-2',
        )}
      >
        {content}
      </button>
    )
  }

  return (
    <span aria-label={label} title={title ?? text} className={sharedClass}>
      {content}
    </span>
  )
}
