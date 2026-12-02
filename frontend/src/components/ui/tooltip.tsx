import { Tooltip as TooltipRoot, TooltipContent, TooltipPortal, TooltipProvider as TooltipProviderRoot, TooltipTrigger } from '@radix-ui/react-tooltip'
import type { ReactNode } from 'react'

export function TooltipProvider({ children }: { children: ReactNode }) {
  return <TooltipProviderRoot delayDuration={400}>{children}</TooltipProviderRoot>
}

export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <TooltipRoot>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipPortal>
        <TooltipContent
          side="bottom"
          sideOffset={6}
          className="z-50 rounded-sm border border-line bg-panel px-2 py-1 text-[11px] text-ink"
        >
          {label}
        </TooltipContent>
      </TooltipPortal>
    </TooltipRoot>
  )
}
