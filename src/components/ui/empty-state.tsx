import * as React from 'react'
import type { LucideIcon } from 'lucide-react'
import { DottedBackdrop } from '@/components/ui/dotted-backdrop'
import { iconByName } from '@/components/ui/icons'
import type { EmptyCopy } from '@/lib/copy'
import { cn } from '@/lib/utils'

// Plan 60 §4: an empty screen is an invitation to act — icon tile, optional title, one sentence, then the action.
export interface EmptyStateProps extends Omit<React.ComponentPropsWithoutRef<'div'>, 'title'> {
  icon: LucideIcon
  /** Plain string, or a node such as <RevealText as="h2"> on the empty map. */
  title?: React.ReactNode
  body: string
  action?: React.ReactNode
  secondary?: React.ReactNode
  size?: 'panel' | 'page'
  /** Static dotted paper behind (never animated inside working screens, plan 70 §4). */
  backdrop?: boolean
}

export const EmptyState = React.forwardRef<HTMLDivElement, EmptyStateProps>(function EmptyState(
  {
    icon: Icon,
    title,
    body,
    action,
    secondary,
    size = 'panel',
    backdrop = false,
    className,
    children,
    ...props
  },
  ref,
) {
  const page = size === 'page'
  const TitleTag = page ? 'h2' : 'h3'
  return (
    <div
      ref={ref}
      data-slot="empty-state"
      data-size={size}
      className={cn(
        'relative flex flex-col items-center justify-center text-center',
        page ? 'min-h-80 gap-4 px-6 py-16' : 'gap-3 px-4 py-8',
        className,
      )}
      {...props}
    >
      {backdrop && <DottedBackdrop animated={false} className="bg-transparent" />}
      <span className="relative flex size-11 items-center justify-center rounded-lg bg-mist-100 text-mist-700">
        <Icon className="size-[22px]" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <div className="relative flex flex-col items-center gap-1.5">
        {title &&
          (typeof title === 'string' ? (
            <TitleTag className={page ? 'font-display text-xl text-ink' : 'text-base font-bold text-ink'}>
              {title}
            </TitleTag>
          ) : (
            title
          ))}
        <p className="max-w-[44ch] text-sm text-ink-muted">{body}</p>
      </div>
      {(action || secondary) && (
        <div className={cn('relative flex flex-wrap items-center justify-center gap-2', page && 'mt-1')}>
          {action}
          {secondary}
        </div>
      )}
      {children}
    </div>
  )
})

/** Props from an EMPTY.* copy entry (icon resolved through ICONS); the caller adds `action` with its own handler. */
export function emptyFromCopy(copy: EmptyCopy): Pick<EmptyStateProps, 'icon' | 'title' | 'body'> {
  return { icon: iconByName(copy.icon), title: copy.title || undefined, body: copy.body }
}
