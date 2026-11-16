import * as React from 'react'
import { Tooltip as TooltipPrimitive } from 'radix-ui'
import { Kbd } from '@/components/ui/kbd'
import { cn } from '@/lib/utils'

// Plan 60 §4: inverse chip, 500 ms delay, 300 ms skip delay. AppShell mounts one TooltipProvider; `Tooltip` also
// carries its own provider so a tooltip outside the shell (Hello styles, tests) never throws.
export const TOOLTIP_DELAY = 500
export const TOOLTIP_SKIP_DELAY = 300

const HasProvider = React.createContext(false)

export function TooltipProvider({
  delayDuration = TOOLTIP_DELAY,
  skipDelayDuration = TOOLTIP_SKIP_DELAY,
  ...props
}: React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Provider>) {
  return (
    <HasProvider.Provider value={true}>
      <TooltipPrimitive.Provider
        delayDuration={delayDuration}
        skipDelayDuration={skipDelayDuration}
        {...props}
      />
    </HasProvider.Provider>
  )
}

/** Radix Tooltip root. Inside AppShell it shares the shell's provider (so the skip delay works across tooltips). */
export function Tooltip(props: React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Root>) {
  const root = <TooltipPrimitive.Root {...props} />
  return React.useContext(HasProvider) ? root : <TooltipProvider>{root}</TooltipProvider>
}

export const TooltipTrigger = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Trigger>
>(function TooltipTrigger(props, ref) {
  return <TooltipPrimitive.Trigger ref={ref} data-slot="tooltip-trigger" {...props} />
})

export interface TooltipContentProps extends React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content> {
  /** Optional shortcut shown after the label, e.g. 'mod+z'. */
  keys?: string
}

export const TooltipContent = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Content>,
  TooltipContentProps
>(function TooltipContent(
  { className, sideOffset = 6, collisionPadding = 8, keys, children, ...props },
  ref,
) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        ref={ref}
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          'z-(--z-tooltip) inline-flex max-w-60 origin-(--radix-tooltip-content-transform-origin) items-center gap-2 rounded-sm bg-inverse px-2 py-1 text-xs text-inverse-foreground shadow-md',
          'duration-120 ease-out data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=instant-open]:animate-in data-[state=instant-open]:fade-in-0',
          className,
        )}
        {...props}
      >
        <span>{children}</span>
        {keys && <Kbd keys={keys} inverse />}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  )
})

export interface WithTooltipProps {
  /** Tooltip text. Icon-only buttons use the same text as their aria-label. */
  label: React.ReactNode
  keys?: string
  side?: TooltipContentProps['side']
  align?: TooltipContentProps['align']
  /** The trigger. Must accept a ref (Button, Chip, … are forwardRef). */
  children: React.ReactElement
}

/** The common case in one element: <WithTooltip label="Undo" keys="mod+z"><Button …/></WithTooltip>. */
export function WithTooltip({ label, keys, side = 'bottom', align, children }: WithTooltipProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side} align={align} keys={keys}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
