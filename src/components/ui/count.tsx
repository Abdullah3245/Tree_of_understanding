import * as React from 'react'
import { AnimatedNumber } from '@/components/ui/animated-number'
import { cn } from '@/lib/utils'

// Plan 60 §4: a small count pill (mist-800 on mist-200, 6.74:1) whose number rolls when it changes.
export interface CountProps extends Omit<React.ComponentPropsWithoutRef<'span'>, 'children'> {
  value: number
  /** Accessible text when the bare number is ambiguous, e.g. "4 files". */
  label?: string
}

export const Count = React.forwardRef<HTMLSpanElement, CountProps>(function Count(
  { value, label, className, ...props },
  ref,
) {
  return (
    <span
      ref={ref}
      data-slot="count"
      // A labelled count is a small image of a number: role="img" makes its label part of the heading or row name
      // (aria-label alone is not allowed on a plain span, and some screen readers skip it).
      role={label ? 'img' : undefined}
      aria-label={label}
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-mist-200 px-1.5 text-xs font-bold text-mist-800 tabular-nums',
        className,
      )}
      {...props}
    >
      <AnimatedNumber value={value} aria-hidden={label ? true : undefined} />
    </span>
  )
})
