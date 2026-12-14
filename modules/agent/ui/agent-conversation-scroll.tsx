'use client'

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { ArrowDownIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const BOTTOM_THRESHOLD_PX = 48

export type AgentConversationScrollHandle = {
  scrollToBottom: (behavior?: ScrollBehavior) => void
}

function isNearBottom(element: HTMLElement): boolean {
  return element.scrollHeight - element.scrollTop - element.clientHeight <= BOTTOM_THRESHOLD_PX
}

function scrollElementToBottom(element: HTMLElement, behavior: ScrollBehavior) {
  if (typeof element.scrollTo === 'function') {
    element.scrollTo({ top: element.scrollHeight, behavior })
  } else {
    element.scrollTop = element.scrollHeight
  }
}

/**
 * 面向 AI 流式对话的克制滚动容器：
 * - 仅在流式生成态（isStreaming=true）且用户停留在底部时跟随新内容贴底；
 * - 对话静止时绝不抢夺滚动条（展开思考过程、审批卡片等不会把视口拽到底部）；
 * - 悬浮“回到底部”按钮严格按真实滚动距离显示，不因内容高度变化误闪。
 */
export function AgentConversationScroll({
  isStreaming,
  resetKey,
  handleRef,
  ariaLabel,
  className,
  contentClassName,
  children,
}: {
  isStreaming: boolean
  resetKey: string
  handleRef?: RefObject<AgentConversationScrollHandle | null>
  ariaLabel: string
  className?: string
  contentClassName?: string
  children: ReactNode
}) {
  const { t } = useI18n()
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const isStreamingRef = useRef(isStreaming)
  const stickWhileStreamingRef = useRef(true)
  const [showScrollButton, setShowScrollButton] = useState(false)

  const syncScrollButton = useCallback((viewport: HTMLElement) => {
    const nearBottom = isNearBottom(viewport)
    setShowScrollButton(!nearBottom)
    return nearBottom
  }, [])

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    stickWhileStreamingRef.current = true
    setShowScrollButton(false)
    const viewport = viewportRef.current
    if (!viewport) return
    scrollElementToBottom(viewport, behavior)
  }, [])

  useImperativeHandle(handleRef, () => ({ scrollToBottom }), [scrollToBottom])

  useEffect(() => {
    isStreamingRef.current = isStreaming
    if (isStreaming && stickWhileStreamingRef.current) {
      const viewport = viewportRef.current
      if (viewport) {
        scrollElementToBottom(viewport, 'auto')
      }
    }
  }, [isStreaming])

  useEffect(() => {
    stickWhileStreamingRef.current = true
    const frame = window.requestAnimationFrame(() => {
      const viewport = viewportRef.current
      if (!viewport) return
      scrollElementToBottom(viewport, 'auto')
      syncScrollButton(viewport)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [resetKey, syncScrollButton])

  useEffect(() => {
    const content = contentRef.current
    const viewport = viewportRef.current
    if (!content || !viewport || typeof ResizeObserver === 'undefined') return

    const observer = new ResizeObserver(() => {
      if (isStreamingRef.current && stickWhileStreamingRef.current) {
        viewport.scrollTop = viewport.scrollHeight
        setShowScrollButton(false)
        return
      }
      syncScrollButton(viewport)
    })

    observer.observe(content)
    return () => observer.disconnect()
  }, [syncScrollButton])

  function handleScroll() {
    const viewport = viewportRef.current
    if (!viewport) return
    const nearBottom = syncScrollButton(viewport)
    stickWhileStreamingRef.current = nearBottom
  }

  return (
    <div className={cn('relative flex min-h-0 flex-1 flex-col overflow-hidden', className)}>
      <div
        ref={viewportRef}
        role="log"
        aria-label={ariaLabel}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <div ref={contentRef} className={cn('flex min-h-full flex-col gap-6 p-4', contentClassName)}>
          {children}
        </div>
      </div>

      {showScrollButton && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t.agent.scrollToBottom}
          onClick={() => scrollToBottom('smooth')}
          className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-background/95 shadow-xs backdrop-blur-xs hover:bg-muted"
        >
          <ArrowDownIcon className="size-4" aria-hidden="true" />
        </Button>
      )}
    </div>
  )
}
