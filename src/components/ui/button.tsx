import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { LoaderCircle } from 'lucide-react'
import { Slot } from 'radix-ui'
import { cn } from '@/lib/utils'

// Plan 60 §4. Selected = aria-pressed="true" (toggle buttons such as Star or the map's Focus); hover is forceable
// with data-force="hover" (Hello styles). React 18: forwardRef, so Button works as an asChild child and an anchor.
export const buttonVariants = cva(
  'relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md text-sm font-bold whitespace-nowrap transition-[color,background-color,border-color,box-shadow,translate] select-none active:translate-y-px disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-action text-white shadow-xs hover:bg-action-hover active:bg-action-active aria-pressed:bg-action-pressed aria-pressed:hover:bg-action-pressed-hover',
        secondary:
          'border border-mist-300 bg-surface text-ink shadow-xs hover:border-mist-400 hover:bg-mist-100 aria-pressed:border-blue-300 aria-pressed:bg-blue-100 aria-pressed:text-blue-800',
        outline:
          'border border-mist-300 bg-surface text-ink shadow-xs hover:border-mist-400 hover:bg-mist-100 aria-pressed:border-blue-300 aria-pressed:bg-blue-100 aria-pressed:text-blue-800',
        ghost: 'text-ink hover:bg-mist-200/70 aria-pressed:bg-blue-100 aria-pressed:text-blue-800',
        destructive: 'border border-danger-line bg-surface text-danger hover:bg-danger-soft',
        link: 'h-auto px-0 text-blue-600 underline-offset-4 hover:text-blue-700 hover:underline active:translate-y-0',
        inverse: 'text-mint hover:bg-mist-800 aria-pressed:bg-mist-800',
      },
      size: {
        sm: 'h-8 px-3',
        default: 'h-9 px-3.5',
        lg: 'h-11 px-5',
        icon: 'size-9',
        'icon-sm': 'size-8',
      },
    },
    compoundVariants: [{ variant: 'link', className: 'h-auto px-0' }],
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

export interface ButtonProps
  extends React.ComponentPropsWithoutRef<'button'>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
  /** Shows a spinner, sets aria-busy and blocks clicks; the label stays for width and screen readers. */
  loading?: boolean
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, asChild = false, loading = false, disabled, children, type, onClick, ...props },
  ref,
) {
  const classes = cn(buttonVariants({ variant, size }), loading && 'cursor-progress', className)
  if (asChild) {
    return (
      <Slot.Root ref={ref} data-slot="button" className={classes} {...props}>
        {children}
      </Slot.Root>
    )
  }
  return (
    <button
      ref={ref}
      data-slot="button"
      type={type ?? 'button'}
      className={classes}
      disabled={disabled}
      aria-busy={loading || undefined}
      onClick={loading ? (e) => e.preventDefault() : onClick}
      {...props}
    >
      {loading ? (
        <>
          <span className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
            <LoaderCircle className="animate-spin" strokeWidth={2} />
          </span>
          {/* opacity, not visibility: the label keeps the button's accessible name while loading */}
          <span className="inline-flex items-center gap-2 opacity-0">{children}</span>
        </>
      ) : (
        children
      )}
    </button>
  )
})
