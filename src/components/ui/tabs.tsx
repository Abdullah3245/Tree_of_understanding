import * as React from 'react'
import { Tabs as TabsPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'

// Plan 60 §4: segmented (topbar Map / Folders), line (Lab), vertical (Settings). The variant is set once on
// TabsList and read by every trigger.
export type TabsVariant = 'segmented' | 'line' | 'vertical'
const VariantContext = React.createContext<TabsVariant>('segmented')

const Tabs = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Root>
>(function Tabs({ className, orientation, ...props }, ref) {
  return (
    <TabsPrimitive.Root
      ref={ref}
      data-slot="tabs"
      orientation={orientation}
      className={cn(orientation === 'vertical' ? 'flex gap-6' : 'flex flex-col gap-4', className)}
      {...props}
    />
  )
})

const LIST: Record<TabsVariant, string> = {
  segmented: 'inline-flex h-9 items-center gap-0.5 rounded-md bg-mist-200/70 p-0.5',
  line: 'flex h-10 items-end gap-5 border-b border-line',
  vertical: 'flex w-50 shrink-0 flex-col gap-0.5',
}
// Forced colors drop the selected fill and shadow, so the active trigger paints itself with system colours there.
// A decorative sliding indicator a caller puts inside the trigger (a span marked aria-hidden, like the topbar's) is
// hidden in that mode so it cannot cover the Highlight fill.
const ACTIVE_FORCED =
  'forced-colors:data-[state=active]:bg-[Highlight]! forced-colors:data-[state=active]:text-[HighlightText]! forced-colors:data-[state=active]:forced-color-adjust-none forced-colors:[&>span[aria-hidden=true]]:hidden'
const TRIGGER: Record<TabsVariant, string> = {
  segmented:
    'h-8 gap-1.5 rounded-sm px-3 text-mist-800 hover:text-ink data-[state=active]:bg-surface data-[state=active]:font-bold data-[state=active]:text-ink data-[state=active]:shadow-xs ' +
    ACTIVE_FORCED,
  line: 'relative h-10 gap-1.5 px-0.5 text-ink-muted after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:bg-transparent after:transition-colors hover:text-ink data-[state=active]:font-bold data-[state=active]:text-ink data-[state=active]:after:bg-blue-600 forced-colors:after:forced-color-adjust-none forced-colors:data-[state=active]:after:bg-[Highlight]!',
  vertical:
    'h-9 w-full justify-start gap-2.5 rounded-md px-3 text-ink hover:bg-mist-200/70 data-[state=active]:bg-surface data-[state=active]:font-bold data-[state=active]:shadow-xs ' +
    ACTIVE_FORCED,
}

export interface TabsListProps extends React.ComponentPropsWithoutRef<typeof TabsPrimitive.List> {
  variant?: TabsVariant
}

const TabsList = React.forwardRef<React.ElementRef<typeof TabsPrimitive.List>, TabsListProps>(
  function TabsList({ className, variant = 'segmented', ...props }, ref) {
    return (
      <VariantContext.Provider value={variant}>
        <TabsPrimitive.List
          ref={ref}
          data-slot="tabs-list"
          data-variant={variant}
          className={cn(LIST[variant], className)}
          {...props}
        />
      </VariantContext.Provider>
    )
  },
)

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(function TabsTrigger({ className, ...props }, ref) {
  const variant = React.useContext(VariantContext)
  return (
    <TabsPrimitive.Trigger
      ref={ref}
      data-slot="tabs-trigger"
      className={cn(
        'inline-flex cursor-pointer items-center text-sm whitespace-nowrap transition-colors select-none disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0',
        TRIGGER[variant],
        className,
      )}
      {...props}
    />
  )
})

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(function TabsContent({ className, ...props }, ref) {
  return (
    <TabsPrimitive.Content
      ref={ref}
      data-slot="tabs-content"
      className={cn('min-w-0 flex-1', className)}
      {...props}
    />
  )
})

export { Tabs, TabsContent, TabsList, TabsTrigger }
