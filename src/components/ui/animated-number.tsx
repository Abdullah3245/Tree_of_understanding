import * as React from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { cn } from '@/lib/utils'

// Plan 60 §3 / plan 70 §8: a changed number rolls (new value up from below, old value up and out), 160 ms,
// tabular figures. No animation on first paint; under reduced motion MotionConfig makes it a plain swap.
export interface AnimatedNumberProps extends Omit<React.ComponentPropsWithoutRef<'span'>, 'children'> {
  value: number
  format?: (n: number) => string
}

export const AnimatedNumber = React.forwardRef<HTMLSpanElement, AnimatedNumberProps>(function AnimatedNumber(
  { value, format, className, ...props },
  ref,
) {
  const text = format ? format(value) : String(value)
  return (
    <span
      ref={ref}
      data-slot="animated-number"
      className={cn('relative inline-flex overflow-hidden tabular-nums', className)}
      {...props}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={text}
          className="inline-block"
          initial={{ y: 6, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -6, opacity: 0 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        >
          {text}
        </motion.span>
      </AnimatePresence>
    </span>
  )
})
