import * as React from 'react'
import { Switch as SwitchPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'

// Plan 60 §4 "Toggle": Radix Switch (role="switch", aria-checked). Always pair it with a visible <label> or an
// aria-label. Off: white track, slate outline and thumb. On: blue-600 track, white thumb. Hover is forceable.
// Forced colors (Windows High Contrast) would flatten both states to an empty pill, so the switch paints itself with
// system colours there: off = Canvas track + CanvasText thumb on the left, on = Highlight track + HighlightText thumb.
export const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>
>(function Switch({ className, ...props }, ref) {
  return (
    <SwitchPrimitive.Root
      ref={ref}
      data-slot="switch"
      className={cn(
        'peer relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-45',
        'data-[state=unchecked]:border-input data-[state=unchecked]:bg-surface data-[state=unchecked]:hover:bg-mist-100',
        'data-[state=checked]:border-action data-[state=checked]:bg-action data-[state=checked]:hover:border-action-hover data-[state=checked]:hover:bg-action-hover',
        'forced-colors:border-[CanvasText]! forced-colors:bg-[Canvas]! forced-colors:forced-color-adjust-none forced-colors:data-[state=checked]:border-[Highlight]! forced-colors:data-[state=checked]:bg-[Highlight]!',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          'pointer-events-none block size-4 rounded-full shadow-xs transition-transform duration-160 ease-out',
          'data-[state=unchecked]:translate-x-[3px] data-[state=unchecked]:bg-mist-600',
          'data-[state=checked]:translate-x-[19px] data-[state=checked]:bg-white',
          'forced-colors:bg-[CanvasText]! forced-colors:data-[state=checked]:bg-[HighlightText]!',
        )}
      />
    </SwitchPrimitive.Root>
  )
})
