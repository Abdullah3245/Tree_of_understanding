import * as React from 'react'
import { formatKeys, isMac } from '@/lib/platform'
import { cn } from '@/lib/utils'

export interface KbdProps extends Omit<React.ComponentPropsWithoutRef<'span'>, 'children'> {
  /** 'mod+k', 'esc', 'shift+mod+z' — `mod` is ⌘ on macOS, Ctrl elsewhere. */
  keys: string
  /** On dark surfaces (tooltip, toast, link banner). */
  inverse?: boolean
  /** Override platform detection (tests, Settings preview). */
  mac?: boolean
}

/** One <kbd> per key, grouped in a span whose accessible text reads the whole shortcut. */
export const Kbd = React.forwardRef<HTMLSpanElement, KbdProps>(function Kbd(
  { keys, inverse = false, mac = isMac, className, ...props },
  ref,
) {
  const parts = formatKeys(keys, mac)
  return (
    <span ref={ref} data-slot="kbd" className={cn('inline-flex items-center gap-0.5', className)} {...props}>
      {parts.map((part, i) => (
        <kbd
          key={`${part}-${i}`}
          className={cn(
            'inline-flex h-5 min-w-5 items-center justify-center rounded-sm border px-1 font-sans text-xs leading-none font-bold tabular-nums',
            inverse
              ? 'border-mist-700 bg-transparent text-mist-300'
              : 'border-mist-300 bg-surface text-mist-700',
          )}
        >
          {part}
        </kbd>
      ))}
    </span>
  )
})
