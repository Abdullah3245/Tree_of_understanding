// src/features/concept/parts.tsx — small pieces shared by the three side panels (overview, concept, file), so they
// read as one family: the type line, section headings with a count, and the quiet footer line.
import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Count } from '@/components/ui/count'
import { cn } from '@/lib/utils'

/** "• Concept", "File · PDF": the one small line above a panel's heading (sentence case, no tracking). */
export function TypeLine({ children, dot = false }: { children: ReactNode; dot?: boolean }) {
  return (
    <p className="flex items-center gap-1.5 text-xs font-bold text-ink-muted">
      {dot && <span aria-hidden="true" className="size-1.5 rounded-full bg-blue-500" />}
      {children}
    </p>
  )
}

export interface SectionHeadingProps {
  id?: string
  title: string
  count?: number
  countLabel?: string
  action?: ReactNode
  className?: string
}

export function SectionHeading({ id, title, count, countLabel, action, className }: SectionHeadingProps) {
  return (
    <div className={cn('flex min-h-8 items-center gap-2', className)}>
      <h3 id={id} className="text-sm font-bold text-ink">
        {title}
      </h3>
      {count !== undefined && <Count value={count} label={countLabel} />}
      <span className="flex-1" />
      {action}
    </div>
  )
}

/** A quiet line at the bottom of a panel: icon, a short bold phrase, then the rest. */
export function PanelNote({
  icon: Icon,
  title,
  children,
  className,
}: {
  icon: LucideIcon
  title?: string
  children?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-start gap-3 text-xs text-ink-muted', className)}>
      <Icon className="mt-0.5 size-4 shrink-0 text-mist-600" strokeWidth={1.75} aria-hidden="true" />
      <div className="min-w-0">
        {title && <p className="font-bold text-ink">{title}</p>}
        {children}
      </div>
    </div>
  )
}
