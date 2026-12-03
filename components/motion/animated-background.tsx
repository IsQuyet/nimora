'use client'
import { cn } from '@/lib/utils'
import { AnimatePresence, Transition, motion } from 'motion/react'
import {
  Children,
  cloneElement,
  ReactElement,
  HTMLAttributes,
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
  const { shouldReduceMotion } = useReducedMotionPreference()
  const isControlled = value !== undefined
  const activeId = isControlled ? value : internalActiveId
  const uniqueId = useId()

  const handleSetActiveId = (id: string | null) => {
    if (!isControlled) {
      setInternalActiveId(id)
    }

    if (onValueChange) {
      onValueChange(id)
    }
  }

  return Children.map(children, (child, index) => {
    const id = child.props['data-id']

    const interactionProps = enableHover
      ? {
          onMouseEnter: (event: React.MouseEvent<HTMLElement>) => {
            handleSetActiveId(id)
            child.props.onMouseEnter?.(event)
          },
          onMouseLeave: (event: React.MouseEvent<HTMLElement>) => {
            handleSetActiveId(null)
            child.props.onMouseLeave?.(event)
          },
          onFocus: (event: React.FocusEvent<HTMLElement>) => {
            handleSetActiveId(id)
            child.props.onFocus?.(event)
          },
          onBlur: (event: React.FocusEvent<HTMLElement>) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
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
        <AnimatePresence initial={false}>
          {activeId === id && (
            <motion.div
              layoutId={shouldReduceMotion ? undefined : `background-${uniqueId}`}
              className={cn('pointer-events-none absolute inset-0', className)}
              transition={shouldReduceMotion ? { duration: 0 } : transition}
              initial={{ opacity: shouldReduceMotion || (value ?? defaultValue) ? 1 : 0 }}
              animate={{
                opacity: 1,
              }}
              exit={{
                opacity: 0,
              }}
            />
          )}
        </AnimatePresence>
        <div className="relative z-10 w-full">{child.props.children}</div>
      </>,
    )
  })
}
