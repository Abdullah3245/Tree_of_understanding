// src/features/privacy/PrivacyStatusButton.tsx — the status bar's privacy state, a link to Settings (plan 50 §5).
// "Demo mode on" → else "This computer only" → else "Sync preview · not connected".
import { HardDrive, ShieldCheck, WifiOff } from 'lucide-react'
import { Link } from 'react-router'
import { useAppStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { SYNC_COPY } from '@/features/privacy/copy'

export interface PrivacyStatusButtonProps {
  className?: string
}

export function PrivacyStatusButton({ className }: PrivacyStatusButtonProps) {
  const demo = useAppStore((s) => s.prefs.demoMode)
  const local = useAppStore((s) => s.prefs.thisComputerOnly)
  const [Icon, text, to] = demo
    ? [ShieldCheck, SYNC_COPY.statusOn, '/settings/demo']
    : local
      ? [HardDrive, SYNC_COPY.statusLocal, '/settings/sync']
      : [WifiOff, SYNC_COPY.statusSync, '/settings/sync']
  return (
    <Link
      to={to}
      data-privacy-status={demo ? 'demo' : local ? 'local' : 'sync'}
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-sm px-1.5 text-xs text-ink-muted transition-colors hover:bg-mist-200 hover:text-ink',
        demo && 'font-bold text-blue-700',
        className,
      )}
    >
      <Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
      {text}
    </Link>
  )
}
