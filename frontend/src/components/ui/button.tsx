import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import type { ButtonHTMLAttributes } from 'react'
import { cn } from '../../lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1 rounded-sm border border-transparent px-2 text-[12px] font-medium whitespace-nowrap text-ink transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-select disabled:pointer-events-none disabled:opacity-40',
  {
    variants: {
      variant: {
        ghost: 'hover:bg-white/8',
        pressed: 'border-select/80 bg-select-dim text-ink',
      },
      size: {
        toolbar: 'h-7',
      },
    },
    defaultVariants: {
      variant: 'ghost',
      size: 'toolbar',
    },
  },
)

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }

export function Button({ className, variant, size, asChild = false, type = 'button', ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button'
  return <Comp className={cn(buttonVariants({ variant, size }), className)} type={asChild ? undefined : type} {...props} />
}
