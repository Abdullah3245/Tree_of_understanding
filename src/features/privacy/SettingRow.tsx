// src/features/privacy/SettingRow.tsx — the one row layout of the Settings page (label + hint at the left, control at
// the right, optional detail underneath), shared by the privacy sections and the rest of Settings.
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface SettingRowProps {
  label: ReactNode
  hint?: ReactNode
  /** id of the control the label names (a <label for>); without it the label is plain text. */
  htmlFor?: string
  /** id for the hint, so the control can point aria-describedby at it. */
  hintId?: string
  control?: ReactNode
  children?: ReactNode
  className?: string
}

export function SettingRow({ label, hint, htmlFor, hintId, control, children, className }: SettingRowProps) {
  return (
    <div
      data-setting-row=""
      className={cn(
        'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-8 gap-y-3 border-t border-line py-4',
        className,
      )}
    >
      <div className="min-w-0">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="block text-sm font-bold text-ink">
            {label}
          </label>
        ) : (
          <p className="text-sm font-bold text-ink">{label}</p>
        )}
        {hint && (
          <p id={hintId} className="mt-0.5 max-w-[60ch] text-sm text-ink-muted">
            {hint}
          </p>
        )}
      </div>
      {control && <div className="flex shrink-0 items-center gap-2">{control}</div>}
      {children && <div className="col-span-2 min-w-0">{children}</div>}
    </div>
  )
}

/** A quiet paragraph inside a section: notices, honest-scope lines. */
export function SettingNote({
  icon,
  children,
  className,
}: {
  icon?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <p className={cn('flex items-start gap-2.5 border-t border-line py-4 text-sm text-ink-muted', className)}>
      {icon}
      <span className="max-w-[64ch]">{children}</span>
    </p>
  )
}
