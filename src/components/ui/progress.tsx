import * as React from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { cn } from '@/lib/utils'

// Plan 60 §4: a 4 px bar. With `value` it is determinate; without, a 30 % bar slides across every 1.2 s
// (static under reduced motion).
export interface ProgressProps extends Omit<React.ComponentPropsWithoutRef<'div'>, 'children'> {
  value?: number
  max?: number
  /** Accessible name, e.g. "Reading text for search". */
  label: string
}

export const Progress = React.forwardRef<HTMLDivElement, ProgressProps>(function Progress(
  { value, max = 100, label, className, ...props },
  ref,
) {
  const reduced = useReducedMotion()
  const determinate = typeof value === 'number' && Number.isFinite(value)
  const pct = determinate ? Math.min(100, Math.max(0, (value / (max || 1)) * 100)) : 0
  return (
    <div
      ref={ref}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={determinate ? max : undefined}
      aria-valuenow={determinate ? value : undefined}
      data-slot="progress"
      data-state={determinate ? (pct >= 100 ? 'complete' : 'loading') : 'indeterminate'}
      className={cn('relative h-1 w-full overflow-hidden rounded-full bg-mist-200', className)}
      {...props}
    >
      {determinate ? (
        <div
          className="h-full rounded-full bg-blue-600 transition-[width] duration-240 ease-out"
          style={{ width: `${pct}%` }}
        />
      ) : reduced ? (
        <div className="absolute inset-y-0 left-0 w-[30%] rounded-full bg-blue-600" />
      ) : (
        <motion.div
          className="absolute inset-y-0 left-0 w-[30%] rounded-full bg-blue-600"
          initial={{ x: '-100%' }}
          animate={{ x: '340%' }}
          transition={{ duration: 1.2, ease: [0.65, 0, 0.35, 1], repeat: Infinity }}
        />
      )}
    </div>
  )
})
