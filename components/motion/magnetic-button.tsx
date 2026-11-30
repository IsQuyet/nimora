'use client'

import * as React from 'react'
import { Button } from '@/components/ui/button'
import { Magnetic, type MagneticProps } from './magnetic'

type MagneticButtonProps = React.ComponentProps<typeof Button> & {
  magnetic?: boolean
  magneticProps?: Omit<MagneticProps, 'children'>
}

/**
 * 带轻度磁吸动效的按钮封装，放置在 components/motion/ 以保持 components/ui/ 无动效依赖。
 */
export function MagneticButton({
  magnetic = true,
  magneticProps,
  ...buttonProps
}: MagneticButtonProps) {
  const button = <Button {...buttonProps} />
  if (!magnetic) return button

  return (
    <Magnetic
      intensity={0.28}
      springOptions={{ bounce: 0 }}
      {...magneticProps}
    >
      {button}
    </Magnetic>
  )
}
