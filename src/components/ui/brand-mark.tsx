import * as React from 'react'
import { cn } from '@/lib/utils'

// Plan 60 §4: the mark — a trunk and two branches in brand blue, four navy nodes. The same drawing is
// public/favicon.svg. Decorative by default; pass `title` to give it a name.
export interface BrandMarkProps extends Omit<React.ComponentPropsWithoutRef<'svg'>, 'children'> {
  size?: number
  title?: string
}

export const BrandMark = React.forwardRef<SVGSVGElement, BrandMarkProps>(function BrandMark(
  { size = 28, title, className, ...props },
  ref,
) {
  return (
    <svg
      ref={ref}
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      data-slot="brand-mark"
      className={cn('shrink-0', className)}
      {...props}
    >
      <path d="M14 24V14M14 14L7 7M14 14l7-7" className="stroke-blue" strokeWidth={2} strokeLinecap="round" />
      <circle cx="14" cy="24" r="2.5" className="fill-navy" />
      <circle cx="14" cy="14" r="2.5" className="fill-navy" />
      <circle cx="7" cy="6.5" r="2.5" className="fill-navy" />
      <circle cx="21" cy="6.5" r="2.5" className="fill-navy" />
    </svg>
  )
})
