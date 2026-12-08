'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { Slot } from 'radix-ui'
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type SpringOptions,
} from 'motion/react'
import { useReducedMotionPreference } from './motion-provider'

const SPRING_CONFIG = { stiffness: 26.7, damping: 4.1, mass: 0.2 }

export type MagneticProps = {
  children: React.ReactNode
  className?: string
  intensity?: number
  range?: number
  maxOffset?: number
  actionArea?: 'self' | 'parent' | 'global'
  springOptions?: SpringOptions
  /** 直接将磁吸位移动效挂载到唯一子元素上，不额外包一层 wrapper div，保留 w-full / flex-1 / Radix asChild 布局语义。 */
  asChild?: boolean
  disabled?: boolean
  ref?: React.Ref<HTMLElement>
}

function supportsFineHoverPointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches
}

/** 将弹簧位移量化到整设备像素，避免 Windows Chromium 合成层在亚像素位置反复重栅格化文字。 */
function snapToDevicePixel(value: number): number {
  const dpr = typeof window !== 'undefined' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1
  const snapped = Math.round(value * dpr) / dpr
  return Object.is(snapped, -0) ? 0 : snapped
}

function clamp(value: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, value))
}

export function Magnetic({
  children,
  className,
  intensity = 0.6,
  range = 100,
  maxOffset = 8,
  actionArea = 'self',
  springOptions = SPRING_CONFIG,
  asChild = false,
  disabled = false,
  ref: forwardedRef,
}: MagneticProps) {
  const [isHovered, setIsHovered] = useState(false)
  const { shouldReduceMotion } = useReducedMotionPreference()
  const elementRef = useRef<HTMLElement | null>(null)

  const setMergedRef = useCallback(
    (node: HTMLElement | null) => {
      elementRef.current = node
      if (typeof forwardedRef === 'function') {
        forwardedRef(node)
      } else if (forwardedRef && typeof forwardedRef === 'object') {
        ;(forwardedRef as React.MutableRefObject<HTMLElement | null>).current = node
      }
    },
    [forwardedRef],
  )

  const x = useMotionValue(0)
  const y = useMotionValue(0)

  const springX = useSpring(x, springOptions)
  const springY = useSpring(y, springOptions)

  const snappedX = useTransform(springX, snapToDevicePixel)
  const snappedY = useTransform(springY, snapToDevicePixel)

  useEffect(() => {
    if (disabled || shouldReduceMotion || !supportsFineHoverPointer()) {
      x.set(0)
      y.set(0)
      springX.jump(0)
      springY.jump(0)
      if (asChild && elementRef.current) {
        elementRef.current.style.transform = ''
      }
      return
    }

    const calculateDistance = (e: MouseEvent) => {
      const el = elementRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const currentTx = snappedX.get()
      const currentTy = snappedY.get()
      const centerX = rect.left - currentTx + rect.width / 2
      const centerY = rect.top - currentTy + rect.height / 2
      const distanceX = e.clientX - centerX
      const distanceY = e.clientY - centerY

      const absoluteDistance = Math.hypot(distanceX, distanceY)
      const effectiveRange = Math.max(range, Math.hypot(rect.width / 2, rect.height / 2) + 24)

      if ((actionArea === 'global' || isHovered) && absoluteDistance <= effectiveRange) {
        const scale = 1 - absoluteDistance / effectiveRange
        x.set(clamp(distanceX * intensity * scale, maxOffset))
        y.set(clamp(distanceY * intensity * scale, maxOffset))
      } else {
        x.set(0)
        y.set(0)
      }
    }

    document.addEventListener('mousemove', calculateDistance)

    return () => {
      document.removeEventListener('mousemove', calculateDistance)
    }
  }, [actionArea, asChild, disabled, isHovered, intensity, maxOffset, range, shouldReduceMotion, snappedX, snappedY, springX, springY, x, y])

  useEffect(() => {
    if (!asChild) return
    const applyTransform = () => {
      const el = elementRef.current
      if (!el) return
      const tx = snappedX.get()
      const ty = snappedY.get()
      el.style.transform = tx === 0 && ty === 0 ? '' : `translate3d(${tx}px, ${ty}px, 0)`
    }
    const unsubX = snappedX.on('change', applyTransform)
    const unsubY = snappedY.on('change', applyTransform)
    applyTransform()
    return () => {
      unsubX()
      unsubY()
      if (elementRef.current) {
        elementRef.current.style.transform = ''
      }
    }
  }, [asChild, snappedX, snappedY])

  useEffect(() => {
    if (disabled || actionArea !== 'parent') return
    const parent = elementRef.current?.parentElement
    if (!parent) return

    const handleParentEnter = () => setIsHovered(true)
    const handleParentLeave = () => setIsHovered(false)

    parent.addEventListener('mouseenter', handleParentEnter)
    parent.addEventListener('mouseleave', handleParentLeave)

    return () => {
      parent.removeEventListener('mouseenter', handleParentEnter)
      parent.removeEventListener('mouseleave', handleParentLeave)
    }
  }, [actionArea, disabled])

  const handleMouseEnter = () => {
    if (!disabled && actionArea === 'self') {
      setIsHovered(true)
    }
  }

  const handleMouseLeave = () => {
    if (actionArea === 'self') {
      setIsHovered(false)
      x.set(0)
      y.set(0)
    }
  }

  if (asChild) {
    return (
      <Slot.Root
        ref={setMergedRef}
        className={className}
        onMouseEnter={actionArea === 'self' ? handleMouseEnter : undefined}
        onMouseLeave={actionArea === 'self' ? handleMouseLeave : undefined}
      >
        {children}
      </Slot.Root>
    )
  }

  return (
    <motion.div
      ref={setMergedRef}
      className={className ?? 'inline-block'}
      onMouseEnter={actionArea === 'self' ? handleMouseEnter : undefined}
      onMouseLeave={actionArea === 'self' ? handleMouseLeave : undefined}
      style={{
        x: snappedX,
        y: snappedY,
      }}
    >
      {children}
    </motion.div>
  )
}
