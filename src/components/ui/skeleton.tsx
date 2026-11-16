import * as React from 'react'
import { cn } from '@/lib/utils'

// Plan 60 §4: shimmering placeholders (static under reduced motion via the base CSS). Each is aria-hidden; the
// container that holds them carries aria-busy="true" and a visually hidden "Loading…" (see SkeletonGroup).
const SHIMMER =
  'rounded-sm bg-mist-200 bg-[linear-gradient(90deg,var(--color-mist-200),var(--color-mist-100),var(--color-mist-200))] bg-size-[200%_100%] animate-shimmer'

export const Skeleton = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<'div'>>(
  function Skeleton({ className, ...props }, ref) {
    return (
      <div ref={ref} aria-hidden="true" data-slot="skeleton" className={cn(SHIMMER, className)} {...props} />
    )
  },
)

export interface SkeletonGroupProps extends React.ComponentPropsWithoutRef<'div'> {
  label?: string
}

/** Wraps skeletons: aria-busy plus one hidden "Loading…" for screen readers. */
export const SkeletonGroup = React.forwardRef<HTMLDivElement, SkeletonGroupProps>(function SkeletonGroup(
  { label = 'Loading…', children, ...props },
  ref,
) {
  return (
    <div ref={ref} aria-busy="true" data-slot="skeleton-group" {...props}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
})

export const SkeletonFileRow = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<'div'>>(
  function SkeletonFileRow({ className, ...props }, ref) {
    return (
      <div
        ref={ref}
        aria-hidden="true"
        data-slot="skeleton-file-row"
        className={cn('flex h-14 items-center gap-3 px-2', className)}
        {...props}
      >
        <Skeleton className="size-9 shrink-0 rounded-md" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-3 w-3/5" />
          <Skeleton className="h-2.5 w-[35%]" />
        </div>
      </div>
    )
  },
)

const LINE_WIDTHS = ['100%', '92%', '96%', '70%']

export interface SkeletonLinesProps extends React.ComponentPropsWithoutRef<'div'> {
  lines: number
}

export const SkeletonLines = React.forwardRef<HTMLDivElement, SkeletonLinesProps>(function SkeletonLines(
  { lines, className, ...props },
  ref,
) {
  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-slot="skeleton-lines"
      className={cn('flex flex-col gap-2.5', className)}
      {...props}
    >
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className="h-3" style={{ width: LINE_WIDTHS[i % LINE_WIDTHS.length] }} />
      ))}
    </div>
  )
})

export const SkeletonCard = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<'div'>>(
  function SkeletonCard({ className, ...props }, ref) {
    return (
      <div
        ref={ref}
        aria-hidden="true"
        data-slot="skeleton-card"
        className={cn('overflow-hidden rounded-lg border border-line bg-surface', className)}
        {...props}
      >
        <Skeleton className="h-37 rounded-none" />
        <div className="flex flex-col gap-2.5 p-5">
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      </div>
    )
  },
)
