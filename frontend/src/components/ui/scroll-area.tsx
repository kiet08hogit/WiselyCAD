import { ScrollArea as ScrollAreaRoot, ScrollAreaScrollbar, ScrollAreaThumb, ScrollAreaViewport } from '@radix-ui/react-scroll-area'
import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

export function ScrollArea({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <ScrollAreaRoot className={cn('h-full overflow-hidden', className)}>
      <ScrollAreaViewport className="h-full w-full">{children}</ScrollAreaViewport>
      <ScrollAreaScrollbar orientation="vertical" className="flex w-2 touch-none p-px select-none">
        <ScrollAreaThumb className="relative flex-1 rounded-full bg-line" />
      </ScrollAreaScrollbar>
    </ScrollAreaRoot>
  )
}
