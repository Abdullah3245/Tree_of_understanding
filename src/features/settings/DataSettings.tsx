// src/features/settings/DataSettings.tsx — Settings › This browser's data (plan 50 §5, §3.2): Reset workspace (undoable,
// through the shell's ResetDialog) and Erase this browser's copy (passcode, settings and cache; never the files or the .tou in the folder).
import { useState } from 'react'
import { CircleAlert, CircleCheck, LoaderCircle, RotateCcw, Trash2, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { SAVE_STATE } from '@/lib/copy'
import { shell } from '@/app/shellStore'
import { requestLocalReset } from '@/lib/privacy/lock'
import { useAppStore } from '@/lib/store'
import { ERASE_COPY, SETTINGS_COPY } from '@/features/privacy/copy'
import { SettingRow } from '@/features/privacy/SettingRow'

const COPY = SETTINGS_COPY.data

export function DataSettings() {
  const readOnly = useAppStore((s) => s.readOnly)
  const save = useAppStore((s) => s.save.state)
  // Reset is the shell's one "Start fresh?" dialog (undoable); only the erase confirmation lives here.
  const [erasing, setErasing] = useState(false)

  return (
    <div>
      <SettingRow label={COPY.saveState} hint={<SaveLine state={save} />} />
      <SettingRow
        label={COPY.reset}
        hint={COPY.resetHint}
        control={
          <Button
            variant="secondary"
            size="sm"
            disabled={readOnly}
            onClick={() => shell().openDialog({ kind: 'reset' })}
          >
            <RotateCcw aria-hidden="true" strokeWidth={1.75} />
            {COPY.reset}
          </Button>
        }
      />
      <SettingRow
        label={ERASE_COPY.button}
        hint={COPY.eraseHint}
        control={
          <Button variant="destructive" size="sm" onClick={() => setErasing(true)}>
            <Trash2 aria-hidden="true" strokeWidth={1.75} />
            {ERASE_COPY.button}
          </Button>
        }
      />

      <Dialog open={erasing} onOpenChange={setErasing}>
        <DialogContent size="sm" role="alertdialog">
          <DialogHeader>
            <DialogTitle>{ERASE_COPY.title}</DialogTitle>
            <DialogDescription>{ERASE_COPY.body}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setErasing(false)}>
              {ERASE_COPY.cancel}
            </Button>
            <Button variant="destructive" onClick={() => requestLocalReset()}>
              {ERASE_COPY.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function SaveLine({ state }: { state: ReturnType<typeof useAppStore.getState>['save']['state'] }) {
  const [Icon, text, tone] =
    state === 'saved'
      ? [CircleCheck, SAVE_STATE.saved, 'text-success']
      : state === 'local-only'
        ? [TriangleAlert, SAVE_STATE.localOnly, 'text-warning']
        : state === 'error'
          ? [CircleAlert, SAVE_STATE.error, 'text-danger']
          : [LoaderCircle, SAVE_STATE.saving, 'text-mist-700']
  return (
    <span className="inline-flex items-center gap-1.5" data-save-state={state}>
      <Icon className={`size-3.5 shrink-0 ${tone}`} strokeWidth={2} aria-hidden="true" />
      {text}
    </span>
  )
}
