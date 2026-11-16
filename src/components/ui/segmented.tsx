import * as React from 'react'
import type { LucideIcon } from 'lucide-react'
import { motion } from 'motion/react'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'

// Plan 60 §4: a radiogroup with roving tabIndex; ←/→ (and ↑/↓, Home/End) move and select; the white indicator
// slides between options (Motion layout, instant under reduced motion via the app's MotionConfig).
export interface SegmentedOption<T extends string | number> {
  value: T
  label: string
  icon?: LucideIcon
  disabled?: boolean
}

export interface SegmentedProps<T extends string | number> extends Omit<
  React.ComponentPropsWithoutRef<'div'>,
  'onChange' | 'defaultValue' | 'aria-label'
> {
  value: T
  onValueChange(value: T): void
  options: ReadonlyArray<SegmentedOption<T>>
  'aria-label': string
  size?: 'sm' | 'default'
  disabled?: boolean
}

function SegmentedInner<T extends string | number>(
  {
    value,
    onValueChange,
    options,
    size = 'default',
    disabled = false,
    className,
    ...props
  }: SegmentedProps<T>,
  ref: React.ForwardedRef<HTMLDivElement>,
) {
  const layoutId = `segmented-${React.useId()}`
  const buttons = React.useRef<Array<HTMLButtonElement | null>>([])
  const enabled = options.map((o) => !disabled && !o.disabled)
  const selectedIndex = options.findIndex((o) => o.value === value)
  const tabStop = selectedIndex >= 0 && enabled[selectedIndex] ? selectedIndex : enabled.indexOf(true)

  const move = (from: number, step: 1 | -1 | 'first' | 'last') => {
    const n = options.length
    let i = step === 'first' ? -1 : step === 'last' ? n : from
    const dir = step === 'last' || step === -1 ? -1 : 1
    for (let k = 0; k < n; k++) {
      i = (i + dir + n) % n
      if (enabled[i]) break
    }
    if (!enabled[i]) return
    onValueChange(options[i]!.value)
    buttons.current[i]?.focus()
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const map: Record<string, 1 | -1 | 'first' | 'last'> = {
      ArrowRight: 1,
      ArrowDown: 1,
      ArrowLeft: -1,
      ArrowUp: -1,
      Home: 'first',
      End: 'last',
    }
    const step = map[e.key]
    if (step === undefined) return
    e.preventDefault()
    move(index, step)
  }

  return (
    <div
      ref={ref}
      role="radiogroup"
      aria-disabled={disabled || undefined}
      data-slot="segmented"
      className={cn(
        'inline-flex items-center gap-0.5 rounded-md bg-mist-200/70 p-0.5',
        size === 'sm' ? 'h-8' : 'h-9',
        disabled && 'opacity-45',
        className,
      )}
      {...props}
    >
      {options.map((option, i) => {
        const checked = option.value === value
        const Icon = option.icon
        return (
          <button
            key={String(option.value)}
            ref={(el) => {
              buttons.current[i] = el
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            disabled={!enabled[i]}
            tabIndex={i === tabStop ? 0 : -1}
            onClick={() => !checked && onValueChange(option.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              'relative inline-flex h-full cursor-pointer items-center justify-center gap-1.5 rounded-sm px-3 text-sm whitespace-nowrap text-mist-800 transition-colors select-none hover:text-ink disabled:cursor-not-allowed disabled:opacity-60',
              size === 'sm' && 'px-2.5',
              checked &&
                'font-bold text-ink forced-colors:text-[HighlightText]! forced-colors:forced-color-adjust-none',
            )}
          >
            {checked && (
              <motion.span
                layoutId={layoutId}
                aria-hidden="true"
                className="absolute inset-0 rounded-sm bg-surface shadow-xs forced-colors:bg-[Highlight]! forced-colors:forced-color-adjust-none"
                transition={{ duration: DURATION.moderate, ease: EASE.out }}
              />
            )}
            <span className="relative inline-flex items-center gap-1.5">
              {Icon && <Icon className="size-4" strokeWidth={1.75} aria-hidden="true" />}
              {option.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Generic forwardRef: keeps `T` inferred from `options` / `value`. */
export const Segmented = React.forwardRef(SegmentedInner) as <T extends string | number>(
  props: SegmentedProps<T> & { ref?: React.ForwardedRef<HTMLDivElement> },
) => React.ReactElement
