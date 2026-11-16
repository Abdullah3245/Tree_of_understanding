import * as React from 'react'
import { X, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

// Plan 60 §4: an inline message with an icon, optional title, body, actions and dismiss. Danger is role="alert";
// the others are plain regions so they do not interrupt a screen reader on every route.
export type BannerTone = 'info' | 'warning' | 'danger' | 'success'

const TONE: Record<BannerTone, { box: string; icon: string }> = {
  info: { box: 'border-blue-200 bg-blue-50', icon: 'text-blue-600' },
  warning: { box: 'border-warning-line bg-warning-soft', icon: 'text-warning' },
  danger: { box: 'border-danger-line bg-danger-soft', icon: 'text-danger' },
  success: { box: 'border-success-line bg-success-soft', icon: 'text-success' },
}

export interface BannerProps extends Omit<React.ComponentPropsWithoutRef<'div'>, 'title'> {
  tone: BannerTone
  icon: LucideIcon
  title?: React.ReactNode
  children: React.ReactNode
  actions?: React.ReactNode
  onDismiss?: () => void
  dismissLabel?: string
}

export const Banner = React.forwardRef<HTMLDivElement, BannerProps>(function Banner(
  { tone, icon: Icon, title, children, actions, onDismiss, dismissLabel = 'Dismiss', className, ...props },
  ref,
) {
  const t = TONE[tone]
  return (
    <div
      ref={ref}
      role={tone === 'danger' ? 'alert' : undefined}
      data-slot="banner"
      data-tone={tone}
      className={cn('flex items-center gap-3 rounded-lg border px-4 py-3 text-sm text-ink', t.box, className)}
      {...props}
    >
      <Icon
        className={cn('size-[18px] shrink-0 self-start', title ? 'mt-0.5' : 'mt-px', t.icon)}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        {title && <p className="font-bold">{title}</p>}
        <div className={cn(title && 'mt-0.5 text-ink-muted')}>{children}</div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={dismissLabel}
          className="-mr-1 inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-sm text-mist-700 transition-colors hover:bg-mist-900/8 hover:text-ink"
        >
          <X className="size-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}
    </div>
  )
})
