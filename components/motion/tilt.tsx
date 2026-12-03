'use client'

import React, { useEffect, useRef } from 'react'
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionStyle,
  type SpringOptions,
} from 'motion/react'
import { useReducedMotionPreference } from './motion-provider'

const DEFAULT_SPRING: SpringOptions = { stiffness: 260, damping: 24, mass: 0.5 }

function supportsFineHoverPointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches
}

export type TiltProps = {
  children: React.ReactNode
  className?: string
  style?: MotionStyle
  /** 最大微倾角度（度），画廊卡片建议 4–6° 保持克制质感。 */
  rotationFactor?: number
  /** 为 true 时模拟真实相纸按压手感（指针压哪侧哪侧微沉）；为 false 时指向处微抬。 */
  isReverse?: boolean
  springOptions?: SpringOptions
}

/**
 * 基于 Motion-Primitives Tilt 理念的 3D 弹簧微倾容器：
 * - 接入全站 `useReducedMotionPreference()`，开启减弱动效或触屏设备时自动保持静止；
 * - 弹簧回到 0° 时将 `transform` 清为 `none`，确保静止态文字保持 2D 锐利不发虚。
 */
export function Tilt({
  children,
  className,
  style,
  rotationFactor = 5,
  isReverse = true,
  springOptions = DEFAULT_SPRING,
}: TiltProps) {
  const { shouldReduceMotion } = useReducedMotionPreference()
  const ref = useRef<HTMLDivElement>(null)

  const x = useMotionValue(0)
  const y = useMotionValue(0)

  const xSpring = useSpring(x, springOptions)
  const ySpring = useSpring(y, springOptions)

  const rotateX = useTransform(
    ySpring,
    [-0.5, 0.5],
    isReverse ? [rotationFactor, -rotationFactor] : [-rotationFactor, rotationFactor],
  )
  const rotateY = useTransform(
    xSpring,
    [-0.5, 0.5],
    isReverse ? [-rotationFactor, rotationFactor] : [rotationFactor, -rotationFactor],
  )

  const transform = useTransform([rotateX, rotateY], (values: number[]) => {
    const [rx = 0, ry = 0] = values
    if (Math.abs(rx) < 0.02 && Math.abs(ry) < 0.02) return 'none'
    return `perspective(1000px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`
  })

  useEffect(() => {
    if (!shouldReduceMotion) return
    x.set(0)
    y.set(0)
    xSpring.jump(0)
    ySpring.jump(0)
  }, [shouldReduceMotion, x, y, xSpring, ySpring])

  function handleMouseMove(event: React.MouseEvent<HTMLDivElement>) {
    if (shouldReduceMotion || !supportsFineHoverPointer() || !ref.current) return
    const rect = ref.current.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const xPct = (event.clientX - rect.left) / rect.width - 0.5
    const yPct = (event.clientY - rect.top) / rect.height - 0.5
    x.set(Math.max(-0.5, Math.min(0.5, xPct)))
    y.set(Math.max(-0.5, Math.min(0.5, yPct)))
  }

  function handleMouseLeave() {
    x.set(0)
    y.set(0)
  }

  return (
    <motion.div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        transformStyle: 'preserve-3d',
        transform,
        ...style,
      }}
      className={className}
    >
      {children}
    </motion.div>
  )
}
