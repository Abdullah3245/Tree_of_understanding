import * as React from 'react'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'

// Plan 60 §4. `modal` passes through Root (the relationship popover uses it). Content scales from the Radix
// transform origin, 160 ms in / 100 ms out.
const Popover = PopoverPrimitive.Root
const PopoverPortal = PopoverPrimitive.Portal

const PopoverTrigger = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Trigger>
>(function PopoverTrigger(props, ref) {
  return <PopoverPrimitive.Trigger ref={ref} data-slot="popover-trigger" {...props} />
})

const PopoverAnchor = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Anchor>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Anchor>
>(function PopoverAnchor(props, ref) {
  return <PopoverPrimitive.Anchor ref={ref} data-slot="popover-anchor" {...props} />
})

const PopoverClose = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Close>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Close>
>(function PopoverClose(props, ref) {
  return <PopoverPrimitive.Close ref={ref} data-slot="popover-close" {...props} />
})

export interface PopoverContentProps extends React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content> {
  /** Render in place instead of in a portal (rarely needed; e.g. inside a dialog that traps focus). */
  inline?: boolean
}

const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  PopoverContentProps
>(function PopoverContent(
  { className, align = 'center', sideOffset = 8, collisionPadding = 12, inline = false, ...props },
  ref,
) {
  const content = (
    <PopoverPrimitive.Content
      ref={ref}
      data-slot="popover-content"
      align={align}
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      className={cn(
        'z-(--z-popover) w-72 origin-(--radix-popover-content-transform-origin) rounded-lg border border-line bg-popover p-4 text-sm text-popover-foreground shadow-lg outline-none',
        'duration-160 data-open:animate-in data-open:ease-out data-open:fade-in-0 data-open:zoom-in-96 data-closed:animate-out data-closed:duration-100 data-closed:ease-in data-closed:fade-out-0 data-closed:zoom-out-96',
        className,
      )}
      {...props}
    />
  )
  return inline ? content : <PopoverPortal>{content}</PopoverPortal>
})

export { Popover, PopoverAnchor, PopoverClose, PopoverContent, PopoverPortal, PopoverTrigger }
