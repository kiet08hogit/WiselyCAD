import { Separator as SeparatorPrimitive } from '@radix-ui/react-separator'
import { cn } from '../../lib/utils'

export function Separator({ className, orientation = 'vertical' }: { className?: string; orientation?: 'horizontal' | 'vertical' }) {
  return (
    <SeparatorPrimitive
      orientation={orientation}
      className={cn(orientation === 'vertical' ? 'h-4 w-px bg-line' : 'h-px w-full bg-line', className)}
    />
  )
}
