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

const backgroundExitVariants: Variants = {
  // 仅彻底移出整组（activeId === null）时淡出；组内切卡时保持 opacity: 1，避免 layoutId 平移中途亮度跌落
  exit: (nextActiveId: string | null) => ({
    opacity: nextActiveId === null ? 0 : 1,
  }),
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
  const [gapParent, setGapParent] = useState<HTMLElement | null>(null)
  const { shouldReduceMotion } = useReducedMotionPreference()
  const isControlled = value !== undefined
  const activeId = isControlled ? value : internalActiveId
  const uniqueId = useId()

  const handleSetActiveId = useCallback(
    (id: string | null) => {
      if (!isControlled) {
        setInternalActiveId(id)
      }

      if (onValueChange) {
        onValueChange(id)
      }
    },
    [isControlled, onValueChange],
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
        <AnimatePresence initial={false} custom={activeId}>
          {activeId === id && (
            <motion.div
              key="animated-bg"
              layoutId={shouldReduceMotion ? undefined : `background-${uniqueId}`}
              className={cn('pointer-events-none absolute inset-0', className)}
              transition={shouldReduceMotion ? { duration: 0 } : transition}
              variants={backgroundExitVariants}
              custom={activeId}
              initial={{ opacity: shouldReduceMotion || (value ?? defaultValue) ? 1 : 0 }}
              animate={{ opacity: 1 }}
              exit="exit"
            />
          )}
        </AnimatePresence>
        <div className="relative z-10 w-full">{child.props.children}</div>
      </>,
    )
  })
}
