import * as React from 'react'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { HISTORY } from '@/lib/copy'
import type { Toast } from '@/lib/store'
import { cn } from '@/lib/utils'

// Plan 60 §4: presentational toast (the Toaster in app/ owns the stack, timers and motion). The Undo / Redo button
// shows only while `canAct` (its history entry is still the top of past / future, plan 20 §3).
export interface ToastCardProps extends Omit<React.ComponentPropsWithoutRef<'div'>, 'children'> {
  toast: Toast
  canAct: boolean
  onAction(): void
  onDismiss(): void
}

const ICON = {
  success: { Icon: CircleCheck, className: 'text-blue-300' },
  info: { Icon: Info, className: 'text-mist-300' },
  error: { Icon: CircleAlert, className: 'text-danger-line' },
} as const

export const ToastCard = React.forwardRef<HTMLDivElement, ToastCardProps>(function ToastCard(
  { toast, canAct, onAction, onDismiss, className, ...props },
  ref,
) {
  const { Icon, className: iconClass } = ICON[toast.kind]
  const action = toast.action && canAct ? toast.action : null
  return (
    <div
      ref={ref}
      role={toast.kind === 'error' ? 'alert' : 'status'}
      data-slot="toast"
      data-kind={toast.kind}
      className={cn(
        'pointer-events-auto flex min-h-14 w-[380px] max-w-[calc(100vw-32px)] items-center gap-3 rounded-lg bg-inverse py-3 pr-2 pl-4 text-mint shadow-lg',
        className,
      )}
      {...props}
    >
      <Icon className={cn('size-[18px] shrink-0', iconClass)} strokeWidth={1.75} aria-hidden="true" />
      <p className="min-w-0 flex-1 text-sm">{toast.message}</p>
      {action && (
        <Button variant="inverse" size="sm" onClick={onAction} className="gap-2 px-2 text-blue-300">
          {action === 'undo' ? HISTORY.undo : HISTORY.redo}
          <Kbd
            keys={action === 'undo' ? HISTORY.undoShortcut : HISTORY.redoShortcut}
            inverse
            aria-hidden="true"
          />
        </Button>
      )}
      <Button
        variant="inverse"
        size="icon-sm"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="text-mist-300 hover:text-mint"
      >
        <X aria-hidden="true" strokeWidth={1.75} />
      </Button>
    </div>
  )
})
