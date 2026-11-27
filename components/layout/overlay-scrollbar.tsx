'use client'

import { useEffect, useRef } from 'react'

const MIN_THUMB_HEIGHT = 32
const IDLE_HIDE_DELAY_MS = 1000

/**
 * 全站视口悬浮滚动条。
 * 配合 `html { scrollbar-width: none }` 隐藏占据布局宽度的原生轨道，
 * 仅在页面可滚动时于视口右侧浮出半透明滑块，兼顾零留白与零横向抖动。
 */
export function OverlayScrollbar() {
  const trackRef = useRef<HTMLDivElement>(null)
  const thumbRef = useRef<HTMLDivElement>(null)
  const dragStateRef = useRef<{ startY: number; startScrollTop: number } | null>(null)
  const hideTimerRef = useRef<number | null>(null)
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    const track = trackRef.current
    const thumb = thumbRef.current
    if (!track || !thumb) return

    function clearHideTimer() {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current)
        hideTimerRef.current = null
      }
    }

    function scheduleHide() {
      clearHideTimer()
      hideTimerRef.current = window.setTimeout(() => {
        if (!dragStateRef.current) {
          track?.setAttribute('data-active', 'false')
        }
      }, IDLE_HIDE_DELAY_MS)
    }

    function syncGeometry() {
      const root = document.documentElement
      const scrollHeight = root.scrollHeight
      const clientHeight = window.innerHeight || root.clientHeight
      const maxScroll = scrollHeight - clientHeight

      if (maxScroll <= 1 || clientHeight <= 0) {
        track!.setAttribute('data-scrollable', 'false')
        track!.setAttribute('data-active', 'false')
        return
      }

      track!.setAttribute('data-scrollable', 'true')
      const trackHeight = track!.clientHeight || clientHeight
      const thumbHeight = Math.max(
        MIN_THUMB_HEIGHT,
        Math.min(trackHeight, Math.round((clientHeight / scrollHeight) * trackHeight)),
      )
      const travel = Math.max(0, trackHeight - thumbHeight)
      const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll))
      const offsetY = Math.round(ratio * travel)

      thumb!.style.height = `${thumbHeight}px`
      thumb!.style.transform = `translate3d(0, ${offsetY}px, 0)`
    }

    function scheduleSync(wake = false) {
      if (wake) {
        track!.setAttribute('data-active', 'true')
        scheduleHide()
      }
      if (rafRef.current !== null) return
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null
        syncGeometry()
      })
    }

    function onScroll() {
      scheduleSync(true)
    }

    function onResize() {
      scheduleSync(false)
    }

    syncGeometry()

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize, { passive: true })

    let resizeObserver: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => scheduleSync(false))
      resizeObserver.observe(document.documentElement)
      if (document.body) {
        resizeObserver.observe(document.body)
      }
    }

    return () => {
      clearHideTimer()
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
      }
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      resizeObserver?.disconnect()
    }
  }, [])

  function handleThumbPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()

    const thumb = thumbRef.current
    const track = trackRef.current
    if (!thumb || !track) return

    dragStateRef.current = {
      startY: event.clientY,
      startScrollTop: window.scrollY,
    }
    track.setAttribute('data-dragging', 'true')
    track.setAttribute('data-active', 'true')
    thumb.setPointerCapture?.(event.pointerId)
  }

  function handleThumbPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragStateRef.current
    const track = trackRef.current
    const thumb = thumbRef.current
    if (!drag || !track || !thumb) return

    const root = document.documentElement
    const clientHeight = window.innerHeight || root.clientHeight
    const maxScroll = Math.max(0, root.scrollHeight - clientHeight)
    const trackHeight = track.clientHeight || clientHeight
    const thumbHeight = thumb.getBoundingClientRect().height || MIN_THUMB_HEIGHT
    const travel = Math.max(1, trackHeight - thumbHeight)
    const deltaY = event.clientY - drag.startY
    const nextTop = Math.min(maxScroll, Math.max(0, drag.startScrollTop + (deltaY / travel) * maxScroll))

    window.scrollTo({ top: nextTop, behavior: 'instant' as ScrollBehavior })
  }

  function handleThumbPointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragStateRef.current) return
    dragStateRef.current = null
    const thumb = thumbRef.current
    const track = trackRef.current
    thumb?.releasePointerCapture?.(event.pointerId)
    track?.setAttribute('data-dragging', 'false')
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current)
    }
    hideTimerRef.current = window.setTimeout(() => {
      track?.setAttribute('data-active', 'false')
    }, IDLE_HIDE_DELAY_MS)
  }

  function handleTrackPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    const track = trackRef.current
    const thumb = thumbRef.current
    if (!track || !thumb || thumb.contains(event.target as Node)) return

    const rect = track.getBoundingClientRect()
    const root = document.documentElement
    const clientHeight = window.innerHeight || root.clientHeight
    const maxScroll = Math.max(0, root.scrollHeight - clientHeight)
    if (maxScroll <= 1 || rect.height <= 0) return

    const thumbHeight = thumb.getBoundingClientRect().height || MIN_THUMB_HEIGHT
    const travel = Math.max(1, rect.height - thumbHeight)
    const clickY = event.clientY - rect.top - thumbHeight / 2
    const ratio = Math.min(1, Math.max(0, clickY / travel))
    window.scrollTo({ top: ratio * maxScroll, behavior: 'smooth' })
  }

  return (
    <div
      ref={trackRef}
      aria-hidden="true"
      data-slot="overlay-scrollbar"
      data-scrollable="false"
      data-active="false"
      data-dragging="false"
      onPointerDown={handleTrackPointerDown}
      className="group pointer-events-none fixed inset-y-0 right-0 z-40 hidden w-3.5 opacity-0 transition-opacity duration-200 select-none sm:block data-[scrollable=true]:pointer-events-auto data-[active=true]:opacity-100 data-[dragging=true]:opacity-100 data-[scrollable=true]:hover:opacity-100"
    >
      <div
        ref={thumbRef}
        onPointerDown={handleThumbPointerDown}
        onPointerMove={handleThumbPointerMove}
        onPointerUp={handleThumbPointerEnd}
        onPointerCancel={handleThumbPointerEnd}
        className="w-full cursor-pointer py-0.5 pr-0.5 pl-1.5 transition-[padding] duration-150 group-hover:pl-1 group-data-[dragging=true]:pl-1"
      >
        <span className="block size-full rounded-full bg-foreground/25 transition-colors duration-150 group-hover:bg-foreground/40 group-data-[dragging=true]:bg-foreground/55" />
      </div>
    </div>
  )
}
