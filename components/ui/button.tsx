'use client'

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"
import { Magnetic, type MagneticProps } from "@/components/motion/magnetic"

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full text-sm whitespace-nowrap select-none transition-colors duration-200 outline-offset-2 outline-ring focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-60 aria-busy:cursor-wait [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/85",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-primary hover:text-primary-foreground",
        outline:
          "border border-input bg-background hover:border-primary/25 hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:hover:bg-accent/70 aria-[pressed=true]:border-primary aria-[pressed=true]:bg-primary aria-[pressed=true]:text-primary-foreground aria-[pressed=true]:hover:bg-primary/90 data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground",
        ghost:
          "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/60 aria-[pressed=true]:bg-accent aria-[pressed=true]:text-foreground aria-[pressed=true]:ring-1 aria-[pressed=true]:ring-border/80 aria-[pressed=true]:hover:bg-accent data-[state=on]:bg-accent data-[state=on]:text-foreground data-[state=on]:ring-1 data-[state=on]:ring-border/80",
        destructive: "bg-destructive text-background hover:bg-destructive/85",
        link: "rounded-sm underline underline-offset-4 hover:text-muted-foreground",
        quiet: "rounded-md text-muted-foreground hover:bg-accent/60 hover:text-foreground",
      },
      size: {
        default: "h-9 px-4",
        sm: "h-8 px-3.5",
        lg: "h-10 px-5 [&_svg:not([class*='size-'])]:size-[18px]",
        icon: "size-9 [&_svg:not([class*='size-'])]:size-[18px]",
        "icon-sm": "size-8",
        text: "-mx-2 min-h-8 px-2 py-1",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

const MAGNETIC_VARIANTS = new Set<NonNullable<VariantProps<typeof buttonVariants>["variant"]>>([
  "default",
  "outline",
  "secondary",
  "destructive",
])

const NON_MAGNETIC_SIZES = new Set<NonNullable<VariantProps<typeof buttonVariants>["size"]>>([
  "icon",
  "icon-sm",
  "text",
])

const DEFAULT_BUTTON_SPRING = { bounce: 0 } as const

function Button({
  className,
  variant,
  size,
  asChild = false,
  magnetic,
  magneticProps,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    /** 覆盖默认磁吸策略；未指定时仅对实体外形常规按钮（default / outline / secondary / destructive 且非 icon / text / disabled）自动启用。 */
    magnetic?: boolean
    magneticProps?: Omit<MagneticProps, "children" | "asChild" | "disabled">
  }) {
  const Comp = asChild ? Slot.Root : "button"
  const resolvedVariant = variant ?? "default"
  const resolvedSize = size ?? "default"
  const defaultMagnetic =
    MAGNETIC_VARIANTS.has(resolvedVariant) && !NON_MAGNETIC_SIZES.has(resolvedSize)
  const useMagnetic = magnetic ?? defaultMagnetic

  const button = (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )

  if (!useMagnetic) return button

  return (
    <Magnetic
      asChild
      intensity={0.28}
      springOptions={DEFAULT_BUTTON_SPRING}
      disabled={Boolean(props.disabled)}
      {...magneticProps}
    >
      {button}
    </Magnetic>
  )
}

export { Button, buttonVariants }
