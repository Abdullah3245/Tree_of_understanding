import * as React from 'react'
import { Sparkles, Waypoints, X, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

// Plan 60 §4. A <button> when it has onClick, else a <span>. The remove control is a separate 20 px button, so a
// clickable chip with a remove action renders as a group of two sibling buttons (never a button inside a button).
export type ChipTone = 'concept' | 'filter' | 'suggestion'

export interface ChipProps extends React.ComponentPropsWithoutRef<'button'> {
  tone?: ChipTone
  selected?: boolean
  /** Leading icon; defaults to Waypoints for concept chips and Sparkles for suggestions. */
  icon?: LucideIcon | null
  onRemove?: () => void
  /** Accessible name of the remove button, e.g. "Unlink file from BFS". Required with onRemove. */
  removeLabel?: string
}

const TONE_ICON: Record<ChipTone, LucideIcon | null> = {
  concept: Waypoints,
  filter: null,
  suggestion: Sparkles,
}

export const chipClasses = (tone: ChipTone, selected: boolean, disabled: boolean) =>
  cn(
    'inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-sm border px-2.5 text-xs font-bold tracking-[0.01em] whitespace-nowrap transition-colors select-none',
    selected
      ? 'border-blue-300 bg-blue-100 text-blue-800'
      : 'border-mist-300 bg-surface text-ink hover:border-mist-400 hover:bg-mist-100',
    tone === 'suggestion' && !selected && 'border-dashed border-blue-400',
    disabled && 'pointer-events-none opacity-45',
  )

export const Chip = React.forwardRef<HTMLElement, ChipProps>(function Chip(
  {
    tone = 'concept',
    selected = false,
    icon,
    onRemove,
    removeLabel,
    className,
    children,
    disabled = false,
    onClick,
    type,
    ...props
  },
  ref,
) {
  const Icon = icon === undefined ? TONE_ICON[tone] : icon
  const label = typeof children === 'string' ? children : undefined
  const body = (
    <>
      {Icon && <Icon className="size-3.5 shrink-0 text-blue-600" strokeWidth={1.75} aria-hidden="true" />}
      <span className="max-w-[180px] truncate" title={label && label.length > 24 ? label : undefined}>
        {children}
      </span>
    </>
  )
  const interactive = typeof onClick === 'function'
  const common = {
    'data-slot': 'chip',
    'data-tone': tone,
    'data-selected': selected || undefined,
  }

  if (!onRemove) {
    if (interactive) {
      return (
        <button
          ref={ref as React.Ref<HTMLButtonElement>}
          type={type ?? 'button'}
          aria-pressed={selected}
          disabled={disabled}
          onClick={onClick}
          className={cn(chipClasses(tone, selected, disabled), 'cursor-pointer', className)}
          {...common}
          {...props}
        >
          {body}
        </button>
      )
    }
    return (
      <span
        ref={ref as React.Ref<HTMLSpanElement>}
        aria-disabled={disabled || undefined}
        className={cn(chipClasses(tone, selected, disabled), className)}
        {...common}
        {...(props as React.HTMLAttributes<HTMLSpanElement>)}
      >
        {body}
      </span>
    )
  }

  // Chip with a remove control: the outer span carries the look; the label (button or text) and the remove button sit
  // side by side inside it.
  return (
    <span
      ref={ref as React.Ref<HTMLSpanElement>}
      aria-disabled={disabled || undefined}
      className={cn(chipClasses(tone, selected, disabled), 'pr-0.5', className)}
      {...common}
      data-force={(props as Record<string, unknown>)['data-force'] as string | undefined}
    >
      {interactive ? (
        <button
          type={type ?? 'button'}
          aria-pressed={selected}
          disabled={disabled}
          onClick={onClick}
          className="-my-1 -ml-1 inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-sm py-1 pl-1"
          {...props}
        >
          {body}
        </button>
      ) : (
        body
      )}
      <button
        type="button"
        aria-label={removeLabel ?? (label ? `Remove ${label}` : 'Remove')}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation()
          onRemove()
        }}
        className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-mist-700 transition-colors hover:bg-mist-200 hover:text-ink"
      >
        <X className="size-3.5" strokeWidth={2} aria-hidden="true" />
      </button>
    </span>
  )
})
