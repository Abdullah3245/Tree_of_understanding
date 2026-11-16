// src/features/privacy/FilePrivacyToggles.tsx — "Private" and "Personal note" switches for the file panel (plan 50 §2.2).
// Both go through markFiles: one undo step, silent for a single file unless it hides the file right now.
import { useId } from 'react'
import { Switch } from '@/components/ui/switch'
import type { FilePath } from '@/lib/model/types'
import { markFiles } from '@/lib/privacy/actions'
import { useAppStore } from '@/lib/store'
import { useFile } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'
import { DEMO_COPY } from '@/features/privacy/copy'

export interface FilePrivacyTogglesProps {
  path: FilePath
  className?: string
}

export function FilePrivacyToggles({ path, className }: FilePrivacyTogglesProps) {
  const entry = useFile(path)
  const readOnly = useAppStore((s) => s.readOnly)
  if (!entry) return null
  return (
    <div className={cn('divide-y divide-line rounded-lg border border-line bg-surface', className)}>
      <ToggleRow
        label={DEMO_COPY.privateToggle}
        hint={DEMO_COPY.privateToggleHint}
        checked={entry.private}
        disabled={readOnly}
        onChange={(on) => markFiles([path], 'private', on)}
      />
      <ToggleRow
        label={DEMO_COPY.noteToggle}
        hint={DEMO_COPY.noteToggleHint}
        checked={entry.note}
        disabled={readOnly}
        onChange={(on) => markFiles([path], 'note', on)}
      />
    </div>
  )
}

function ToggleRow(props: {
  label: string
  hint: string
  checked: boolean
  disabled: boolean
  onChange(on: boolean): void
}) {
  const id = useId()
  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-sm font-bold text-ink">
          {props.label}
        </label>
        <p id={`${id}-hint`} className="text-xs text-ink-muted">
          {props.hint}
        </p>
      </div>
      <Switch
        id={id}
        aria-describedby={`${id}-hint`}
        checked={props.checked}
        disabled={props.disabled}
        onCheckedChange={props.onChange}
      />
    </div>
  )
}
