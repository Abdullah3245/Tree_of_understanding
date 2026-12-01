// src/features/privacy/LockSettings.tsx — Settings › Lock screen (plan 50 §5, §3.2, §3.4–3.5): passcode set / change /
// remove, Lock now (⌘⇧L), the auto-lock delay, the password-locked files ("Lock all again"), and an honest line about
// what the lock does not do.
import { useId, useState } from 'react'
import { Info, KeyRound, LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { AutoLockMinutes } from '@/lib/model/types'
import { relockAllFiles } from '@/lib/privacy/fileLock'
import { isPasscodeSupported } from '@/lib/privacy/passcode'
import { useAppStore } from '@/lib/store'
import { useView } from '@/lib/store/hooks'
import {
  LOCK_SETTINGS_COPY as COPY,
  FILE_LOCK_COPY,
  LOCK_SHORTCUT,
  PASSCODE_COPY,
} from '@/features/privacy/copy'
import { lockNow } from '@/features/privacy/lockActions'
import { PasscodeDialog, type PasscodeDialogMode } from '@/features/privacy/PasscodeDialog'
import { SettingNote, SettingRow } from '@/features/privacy/SettingRow'

export function LockSettings() {
  const ids = useId()
  const hasPasscode = useAppStore((s) => s.prefs.passcode !== null)
  const minutes = useAppStore((s) => s.prefs.autoLockMinutes)
  const [mode, setMode] = useState<PasscodeDialogMode>('set')
  const [open, setOpen] = useState(false)
  const ask = (next: PasscodeDialogMode) => {
    setMode(next)
    setOpen(true)
  }
  const supported = isPasscodeSupported()

  return (
    <div data-passcode={hasPasscode ? 'set' : 'none'}>
      <SettingRow
        label={
          <span className="inline-flex items-center gap-2">
            <LockKeyhole
              className={hasPasscode ? 'size-4 text-blue-600' : 'size-4 text-mist-600'}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            {hasPasscode ? COPY.statusSet : COPY.statusNone}
          </span>
        }
        hint={!supported ? PASSCODE_COPY.unsupported : hasPasscode ? COPY.statusSetHint : COPY.statusNoneHint}
        control={
          hasPasscode ? (
            <>
              <Button variant="secondary" size="sm" disabled={!supported} onClick={() => ask('change')}>
                {COPY.changeButton}
              </Button>
              <Button variant="destructive" size="sm" disabled={!supported} onClick={() => ask('remove')}>
                {COPY.removeButton}
              </Button>
            </>
          ) : (
            <Button size="sm" disabled={!supported} onClick={() => ask('set')}>
              {COPY.setButton}
            </Button>
          )
        }
      />

      <SettingRow
        label={COPY.lockNow}
        hint={
          <>
            {COPY.lockNowHint} <Kbd keys={LOCK_SHORTCUT} className="ml-1 align-middle" />
          </>
        }
        control={
          <Button variant="secondary" size="sm" disabled={!hasPasscode} onClick={() => lockNow()}>
            <LockKeyhole aria-hidden="true" strokeWidth={1.75} />
            {COPY.lockNow}
          </Button>
        }
      />

      <SettingRow
        label={COPY.autoLock}
        htmlFor={`${ids}-auto`}
        hint={COPY.autoLockHint}
        hintId={`${ids}-auto-hint`}
        control={
          <Select
            value={String(minutes)}
            onValueChange={(v) =>
              useAppStore.getState().setPrefs({ autoLockMinutes: Number(v) as AutoLockMinutes })
            }
          >
            <SelectTrigger id={`${ids}-auto`} aria-describedby={`${ids}-auto-hint`} className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COPY.autoLockOptions.map((o) => (
                <SelectItem key={o.value} value={String(o.value)}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <LockedFilesRow />

      <SettingNote
        icon={
          <KeyRound className="mt-0.5 size-4 shrink-0 text-mist-700" strokeWidth={1.75} aria-hidden="true" />
        }
      >
        {COPY.storage}
      </SettingNote>
      <SettingNote
        icon={<Info className="mt-0.5 size-4 shrink-0 text-blue-600" strokeWidth={1.75} aria-hidden="true" />}
      >
        {COPY.scope}
      </SettingNote>

      <PasscodeDialog mode={mode} open={open} onOpenChange={setOpen} />
    </div>
  )
}

/** How many files have a password lock (counted from the view, so Demo mode's hidden files are not counted, as on every
 *  other screen), and "Lock all again" for the ones unlocked in this tab. */
function LockedFilesRow() {
  const view = useView()
  let locked = 0
  let open = 0
  for (const f of view.files) {
    if (!f.hasLock) continue
    locked++
    if (!f.locked) open++
  }
  const relockAll = () => {
    if (relockAllFiles())
      useAppStore.getState().pushToast({ kind: 'success', message: FILE_LOCK_COPY.settings.lockedAll(open) })
  }
  return (
    <SettingRow
      label={FILE_LOCK_COPY.settings.label}
      hint={locked ? FILE_LOCK_COPY.settings.summary(locked, open) : FILE_LOCK_COPY.settings.none}
      control={
        <Button variant="secondary" size="sm" disabled={open === 0} onClick={relockAll}>
          <LockKeyhole aria-hidden="true" strokeWidth={1.75} />
          {FILE_LOCK_COPY.settings.lockAll}
        </Button>
      }
    />
  )
}
