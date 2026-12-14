'use client'
import { cn } from '@/lib/utils'
import { AnimatePresence, Transition, motion, type Variants } from 'motion/react'
import {
  Children,
  cloneElement,
  ReactElement,
  HTMLAttributes,
  useCallback,
  useEffect,
  useState,
  useId,
} from 'react'
import { useReducedMotionPreference } from './motion-provider'

type AnimatedBackgroundItemProps = HTMLAttributes<HTMLElement> & {
  'data-id': string
  'data-checked'?: 'true' | 'false'
}

export type AnimatedBackgroundProps = {
  children:
    | ReactElement<AnimatedBackgroundItemProps>[]
    | ReactElement<AnimatedBackgroundItemProps>
  /** 受控选中项，null 表示清空选择。 */
  value?: string | null
  /** 非受控初始值，后续变化不覆盖内部选择。 */
  defaultValue?: string
  onValueChange?: (newActiveId: string | null) => void
  className?: string
  transition?: Transition
  enableHover?: boolean
  /** 让子项占满容器宽度（适用于纵向列表或网格卡片）。 */
  fullWidth?: boolean
}

/**
 * 规避 motion@11 AcceleratedAnimation(WAAPI) 结束时先同步 `animation.cancel()`、
 * 下一帧才回写 `style.opacity = "1"` 导致的结尾 1 帧闪黑（见 AcceleratedAnimation.mjs）。
 * 传入稳定的空 `onUpdate` 使 opacity 走主线程逐帧直写 style，避免 WAAPI 撤层闪烁。
 */
const useMainThreadOpacity = () => {}

const FADE_TRANSITION = { duration: 0.15, ease: 'easeOut' } as const

type PresenceCustom = {
  activeId: string | null
  shouldReduceMotion: boolean
}

const backgroundVariants: Variants = {
  initial: (custom: { skipFade: boolean }) => ({
    opacity: custom.skipFade ? 1 : 0,
  }),
  animate: {
    opacity: 1,
  },
  exit: (custom: PresenceCustom) =>
    custom.activeId === null && !custom.shouldReduceMotion
      ? { opacity: 0, transition: FADE_TRANSITION }
      : { opacity: 1, transition: { duration: 0 } },
}

export function AnimatedBackground({
  children,
  value,
  defaultValue,
  onValueChange,
  className,
  transition,
  enableHover = false,
  fullWidth = false,
}: AnimatedBackgroundProps) {
  const [internalActiveId, setInternalActiveId] = useState<string | null>(
    defaultValue ?? null,
  )
  const [isSwitchingItem, setIsSwitchingItem] = useState(false)
  const [gapParent, setGapParent] = useState<HTMLElement | null>(null)
  const { shouldReduceMotion } = useReducedMotionPreference()
  const isControlled = value !== undefined
  const activeId = isControlled ? value : internalActiveId
  const uniqueId = useId()

  const handleSetActiveId = useCallback(
    (id: string | null) => {
      setIsSwitchingItem(activeId !== null && id !== null && activeId !== id)

      if (!isControlled) {
        setInternalActiveId(id)
      }

      if (onValueChange) {
        onValueChange(id)
      }
    },
    [activeId, isControlled, onValueChange],
  )

  useEffect(() => {
    if (!gapParent) return
    const onParentLeave = () => {
      setGapParent(null)
      handleSetActiveId(null)
    }
    gapParent.addEventListener('mouseleave', onParentLeave, { once: true })
    return () => {
      gapParent.removeEventListener('mouseleave', onParentLeave)
    }
  }, [gapParent, handleSetActiveId])

  const exitCustom: PresenceCustom = { activeId, shouldReduceMotion }
  const resolvedTransition: Transition = shouldReduceMotion
    ? { duration: 0 }
    : {
        ...transition,
        opacity: FADE_TRANSITION,
      }

  return Children.map(children, (child, index) => {
    const id = child.props['data-id']

    const interactionProps = enableHover
      ? {
          onMouseEnter: (event: React.MouseEvent<HTMLElement>) => {
            setGapParent(null)
            handleSetActiveId(id)
            child.props.onMouseEnter?.(event)
          },
          onMouseLeave: (event: React.MouseEvent<HTMLElement>) => {
            const parent = event.currentTarget.parentElement
            const nextTarget = event.relatedTarget
            // 鼠标仍在同组容器内（滑过 gap 缝隙或直接进入相邻卡片）时暂不清空，待移出整组容器再清空
            if (parent && nextTarget instanceof Node && parent.contains(nextTarget)) {
              setGapParent(parent)
            } else {
              setGapParent(null)
              handleSetActiveId(null)
            }
            child.props.onMouseLeave?.(event)
          },
          onFocus: (event: React.FocusEvent<HTMLElement>) => {
            setGapParent(null)
            handleSetActiveId(id)
            child.props.onFocus?.(event)
          },
          onBlur: (event: React.FocusEvent<HTMLElement>) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setGapParent(null)
              handleSetActiveId(null)
            }
            child.props.onBlur?.(event)
          },
        }
      : {
          onClick: (event: React.MouseEvent<HTMLElement>) => {
            handleSetActiveId(id)
            child.props.onClick?.(event)
          },
        }

    const skipOpacityFade = shouldReduceMotion || isSwitchingItem || Boolean(value ?? defaultValue)

    return cloneElement(
      child,
      {
        key: index,
        className: cn(
          fullWidth ? 'relative flex w-full' : 'relative inline-flex',
          child.props.className,
        ),
        'data-checked': activeId === id ? 'true' : 'false',
        ...interactionProps,
      },
      <>
        <AnimatePresence initial={false} custom={exitCustom}>
          {activeId === id && (
            <motion.div
              key="animated-bg"
              layoutId={shouldReduceMotion ? undefined : `background-${uniqueId}`}
              className={cn('pointer-events-none absolute inset-0', className)}
              transition={resolvedTransition}
              variants={backgroundVariants}
              custom={{ ...exitCustom, skipFade: skipOpacityFade }}
              initial="initial"
              animate="animate"
              exit="exit"
              onUpdate={useMainThreadOpacity}
            />
          )}
        </AnimatePresence>
        <div className="relative z-10 w-full">{child.props.children}</div>
      </>,
    )
  })
}
