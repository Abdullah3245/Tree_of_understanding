// src/features/privacy/PrivacyCard.tsx — the Demo-mode card in the sidebar footer (plan 60 §5, plan 50 §2.2).
// The title ("Demo mode is on" / "Demo mode is off") links to Settings › Demo mode; the switch, named "Demo mode",
// flips it in place (passcode asked when leaving it).
import { useId } from 'react'
import { Shield, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router'
import { useAppStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { DEMO_COPY } from '@/features/privacy/copy'
import { DemoModeSwitch } from '@/features/privacy/DemoModeSwitch'

export interface PrivacyCardProps {
  className?: string
}

export function PrivacyCard({ className }: PrivacyCardProps) {
  const on = useAppStore((s) => s.prefs.demoMode)
  const hint = useId()
  const Icon = on ? ShieldCheck : Shield
  return (
    <div
      data-privacy-card={on ? 'on' : 'off'}
      className={cn(
        'flex items-center gap-2.5 rounded-lg border bg-surface px-3 py-2.5 transition-colors',
        on ? 'border-blue-200' : 'border-line',
        className,
      )}
    >
      <Icon
        className={cn('size-[18px] shrink-0', on ? 'text-blue-600' : 'text-mist-600')}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <Link
          to="/settings/demo"
          title={DEMO_COPY.cardLink}
          className="block truncate rounded-sm text-sm font-bold text-ink hover:text-blue-700 hover:underline"
        >
          {on ? DEMO_COPY.cardTitleOn : DEMO_COPY.cardTitleOff}
        </Link>
        <p id={hint} className="line-clamp-2 text-xs text-pretty text-ink-muted">
          {on ? DEMO_COPY.cardOn : DEMO_COPY.cardOff}
        </p>
      </div>
      <DemoModeSwitch aria-label={DEMO_COPY.switchLabel} aria-describedby={hint} />
    </div>
  )
}
