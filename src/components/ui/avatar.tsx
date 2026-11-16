import * as React from 'react'
import { cn } from '@/lib/utils'

// Plan 60 §4: the student's initial in a 32 px circle (Fjalla One, blue-800 on blue-100, 8.16:1).
export interface AvatarProps extends Omit<React.ComponentPropsWithoutRef<'span'>, 'children'> {
  /** Display name; the first letter is shown. In Demo mode pass "Demo Student". */
  name: string
  size?: 32 | 40
}

export const Avatar = React.forwardRef<HTMLSpanElement, AvatarProps>(function Avatar(
  { name, size = 32, className, ...props },
  ref,
) {
  const initial = (Array.from(name.trim())[0] ?? 'S').toUpperCase()
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-slot="avatar"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-blue-100 font-display text-blue-800',
        size === 32 ? 'size-8 text-base' : 'size-10 text-lg',
        className,
      )}
      {...props}
    >
      {initial}
    </span>
  )
})
