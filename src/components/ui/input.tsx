import * as React from 'react'
import { CircleAlert, Search, X } from 'lucide-react'
import { Label as LabelPrimitive } from 'radix-ui'
import { Kbd } from '@/components/ui/kbd'
import { cn } from '@/lib/utils'

// Plan 60 §4. Validation shows on blur and submit, never per keystroke (except CharCount). aria-invalid turns the
// border danger; link a FieldError with aria-describedby. Focus = the app's 2 px ring (plan §8.2) plus the blue
// border. No outline at rest (outline-hidden would draw one in forced colors); the solid focus ring stays visible
// there because forced colors only recolour it.
const FIELD =
  'w-full rounded-md border border-input bg-surface px-3 text-sm text-ink transition-colors outline-none placeholder:text-ink-muted hover:border-mist-700 focus-visible:border-blue-600 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus focus-visible:outline-solid disabled:pointer-events-none disabled:bg-mist-100 disabled:opacity-60 aria-invalid:border-danger aria-invalid:hover:border-danger'

export const Input = React.forwardRef<HTMLInputElement, React.ComponentPropsWithoutRef<'input'>>(
  function Input({ className, type = 'text', ...props }, ref) {
    return (
      <input ref={ref} type={type} data-slot="input" className={cn(FIELD, 'h-9', className)} {...props} />
    )
  },
)

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentPropsWithoutRef<'textarea'>>(
  function Textarea({ className, ...props }, ref) {
    return (
      <textarea
        ref={ref}
        data-slot="textarea"
        className={cn(FIELD, 'min-h-22 resize-y py-2 leading-5', className)}
        {...props}
      />
    )
  },
)

export const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>
>(function Label({ className, ...props }, ref) {
  return (
    <LabelPrimitive.Root
      ref={ref}
      data-slot="label"
      className={cn(
        'text-sm font-bold text-ink select-none peer-disabled:cursor-not-allowed peer-disabled:opacity-60',
        className,
      )}
      {...props}
    />
  )
})

export const FieldHint = React.forwardRef<HTMLParagraphElement, React.ComponentPropsWithoutRef<'p'>>(
  function FieldHint({ className, ...props }, ref) {
    return (
      <p ref={ref} data-slot="field-hint" className={cn('text-xs text-ink-muted', className)} {...props} />
    )
  },
)

export const FieldError = React.forwardRef<HTMLParagraphElement, React.ComponentPropsWithoutRef<'p'>>(
  function FieldError({ className, children, ...props }, ref) {
    if (!children) return null
    return (
      <p
        ref={ref}
        data-slot="field-error"
        className={cn('flex items-center gap-1.5 text-xs text-danger', className)}
        {...props}
      >
        <CircleAlert className="size-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
        <span>{children}</span>
      </p>
    )
  },
)

export interface CharCountProps extends Omit<React.ComponentPropsWithoutRef<'span'>, 'children'> {
  value: string
  max: number
}

/** "12 / 60", announced politely; turns danger above the limit. */
export const CharCount = React.forwardRef<HTMLSpanElement, CharCountProps>(function CharCount(
  { value, max, className, ...props },
  ref,
) {
  const n = Array.from(value).length
  return (
    <span
      ref={ref}
      data-slot="char-count"
      aria-live="polite"
      className={cn('text-xs text-ink-muted tabular-nums', n > max && 'font-bold text-danger', className)}
      {...props}
    >
      {n} / {max}
    </span>
  )
})

export interface SearchFieldProps extends Omit<
  React.ComponentPropsWithoutRef<'input'>,
  'value' | 'onChange' | 'type'
> {
  value: string
  onValueChange(value: string): void
  /** Called after the clear button empties the field (focus stays in the field). */
  onClear?(): void
  /** Shortcut hint shown while the field is empty, e.g. 'mod+k'. */
  shortcut?: string
  /** Accessible name of the clear button. */
  clearLabel?: string
  inputClassName?: string
}

/** Search icon at the left, clear X at the right once there is text. */
export const SearchField = React.forwardRef<HTMLInputElement, SearchFieldProps>(function SearchField(
  {
    value,
    onValueChange,
    onClear,
    shortcut,
    clearLabel = 'Clear search',
    className,
    inputClassName,
    onKeyDown,
    ...props
  },
  ref,
) {
  const inner = React.useRef<HTMLInputElement | null>(null)
  const setRefs = (el: HTMLInputElement | null) => {
    inner.current = el
    if (typeof ref === 'function') ref(el)
    else if (ref) ref.current = el
  }
  const clear = () => {
    onValueChange('')
    onClear?.()
    inner.current?.focus()
  }
  return (
    <div data-slot="search-field" className={cn('relative flex items-center', className)}>
      <Search
        className="pointer-events-none absolute left-3 size-4 text-mist-700"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <input
        ref={setRefs}
        type="search"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.preventDefault()
            clear()
          }
          onKeyDown?.(e)
        }}
        className={cn(
          FIELD,
          'h-9 pr-9 pl-9 [&::-webkit-search-cancel-button]:appearance-none',
          shortcut && !value && 'pr-14',
          inputClassName,
        )}
        {...props}
      />
      {value ? (
        <button
          type="button"
          aria-label={clearLabel}
          onClick={clear}
          className="absolute right-1.5 inline-flex size-6 cursor-pointer items-center justify-center rounded-sm text-mist-700 transition-colors hover:bg-mist-200 hover:text-ink"
        >
          <X className="size-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      ) : (
        shortcut && (
          <Kbd keys={shortcut} className="pointer-events-none absolute right-2" aria-hidden="true" />
        )
      )}
    </div>
  )
})
