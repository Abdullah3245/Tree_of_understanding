// src/features/privacy/PasscodeDialog.tsx — set / change / remove the passcode, and leave Demo mode (plan 50 §3.2).
// A Radix dialog: unlike the lock screen it closes with Escape. Every check of an existing passcode goes through the
// shared throttle in lock.ts (checkPasscode), so this dialog gives no extra tries.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { leaveDemo } from '@/lib/privacy/actions'
import {
  changePasscode,
  checkPasscode,
  removePasscode,
  setPasscode,
  type PasscodeCheck,
} from '@/lib/privacy/lock'
import { PASSCODE_LENGTH, isPasscodeSupported } from '@/lib/privacy/passcode'
import { useAppStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { useReturnFocus } from '@/app/useReturnFocus'
import { LOCK_COPY, PASSCODE_COPY, formatWait } from '@/features/privacy/copy'
import { PasscodeInput, type PasscodeInputHandle } from '@/features/privacy/PasscodeInput'
import { useCountdown } from '@/features/privacy/useCountdown'

export type PasscodeDialogMode = 'set' | 'change' | 'remove' | 'leaveDemo'
export interface PasscodeDialogProps {
  mode: PasscodeDialogMode
  open: boolean
  onOpenChange(open: boolean): void
  /** After the action succeeded (the dialog has already asked to close). */
  onDone?(): void
}

type Step = 'current' | 'choose' | 'confirm'
const STEPS: Record<PasscodeDialogMode, Step[]> = {
  set: ['choose', 'confirm'],
  change: ['current', 'choose', 'confirm'],
  remove: ['current'],
  leaveDemo: ['current'],
}
const TITLES = {
  set: PASSCODE_COPY.set,
  change: PASSCODE_COPY.change,
  remove: PASSCODE_COPY.remove,
  leaveDemo: PASSCODE_COPY.leaveDemo,
} as const

export function PasscodeDialog({ mode, open, onOpenChange, onDone }: PasscodeDialogProps) {
  // A fresh flow (no digits, step 1) on every open; the old one stays mounted while the dialog fades out.
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setSession((n) => n + 1)
  }
  const returnFocus = useReturnFocus(open)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" onCloseAutoFocus={returnFocus}>
        <PasscodeFlow
          key={`${mode}-${session}`}
          mode={mode}
          onDone={() => {
            onOpenChange(false)
            onDone?.()
          }}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function PasscodeFlow({
  mode,
  onDone,
  onCancel,
}: {
  mode: PasscodeDialogMode
  onDone(): void
  onCancel(): void
}) {
  const ids = useId()
  const steps = STEPS[mode]
  const copy = TITLES[mode]
  const supported = isPasscodeSupported()
  const input = useRef<PasscodeInputHandle>(null)
  const [stepIndex, setStepIndex] = useState(0)
  const [typed, setTyped] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false) // red boxes after a refusal, until the next digit is typed
  const [retryAt, setRetryAt] = useState(0)
  const [busy, setBusy] = useState(false)
  const current = useRef('') // the verified current passcode (change only), held for the final call
  const chosen = useRef('') // the first entry of the new passcode
  const remaining = useCountdown(retryAt)
  const waiting = remaining > 0
  const step = steps[stepIndex]!
  const last = stepIndex === steps.length - 1
  const autoSubmit = !last || step === 'current'

  // Each step starts empty with focus in box 1 (the input is keyed by step).
  useEffect(() => {
    input.current?.focus()
  }, [stepIndex, waiting])

  const label =
    step === 'current'
      ? PASSCODE_COPY.steps.current
      : step === 'confirm'
        ? PASSCODE_COPY.steps.confirm
        : mode === 'set'
          ? PASSCODE_COPY.steps.choose
          : PASSCODE_COPY.steps.newCode

  const goTo = (index: number, note: string | null = null) => {
    setTyped('')
    setMessage(note)
    setInvalid(note !== null)
    setStepIndex(index)
  }

  /** A refused check: show the same messages as the lock screen. */
  const refused = (check: Exclude<PasscodeCheck, { ok: true }>) => {
    if (check.reason === 'busy') return
    if (check.retryAt > Date.now()) {
      setRetryAt(check.retryAt)
      setMessage(null)
      setInvalid(false)
      input.current?.clear()
      setTyped('')
      return
    }
    setMessage(check.reason === 'none' ? null : LOCK_COPY.wrong(check.attemptsLeft))
    setInvalid(check.reason !== 'none')
    setTyped('')
    input.current?.reject()
  }

  /** Something outside the digits went wrong (Web Crypto refused, a passcode appeared in another tab). */
  const failed = (note: string) => {
    setMessage(note)
    setInvalid(false)
    setTyped('')
    input.current?.clear()
  }

  const toast = (text: string) => useAppStore.getState().pushToast({ kind: 'success', message: text })

  const submit = async (code: string) => {
    if (busy || waiting || !supported || code.length !== PASSCODE_LENGTH) return
    setBusy(true)
    try {
      if (step === 'current') {
        const check =
          mode === 'remove'
            ? await removePasscode(code)
            : mode === 'leaveDemo'
              ? await leaveDemo(code)
              : await checkPasscode(code)
        if (!check.ok) return refused(check)
        if (mode === 'remove') {
          toast(PASSCODE_COPY.remove.done)
          return onDone()
        }
        if (mode === 'leaveDemo') return onDone() // setDemo(false) has announced it
        current.current = code
        return goTo(stepIndex + 1)
      }
      if (step === 'choose') {
        chosen.current = code
        return goTo(stepIndex + 1)
      }
      // confirm
      if (code !== chosen.current) {
        chosen.current = ''
        return goTo(steps.indexOf('choose'), PASSCODE_COPY.mismatch)
      }
      if (mode === 'set') {
        // false = a passcode was set meanwhile (another tab): never overwrite it without the current code.
        if (!(await setPasscode(code))) return failed(PASSCODE_COPY.set.alreadySet)
        toast(PASSCODE_COPY.set.done())
        return onDone()
      }
      const check = await changePasscode(current.current, code)
      if (!check.ok) return refused(check)
      toast(PASSCODE_COPY.change.done)
      onDone()
    } catch {
      failed(PASSCODE_COPY.failed)
    } finally {
      setBusy(false)
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    void submit(typed)
  }

  // Steps before the last advance on their own; their button reads "Continue" so it never promises a save.
  const submitLabel =
    mode === 'set'
      ? last
        ? PASSCODE_COPY.set.submit
        : PASSCODE_COPY.set.next
      : mode === 'change'
        ? last
          ? PASSCODE_COPY.change.submit
          : PASSCODE_COPY.change.next
        : copy.submit

  const status = !supported
    ? PASSCODE_COPY.unsupported
    : waiting
      ? LOCK_COPY.wait(formatWait(remaining))
      : message

  return (
    <form onSubmit={onSubmit} className="grid gap-5" data-passcode-step={step}>
      <DialogHeader>
        <DialogTitle>{copy.title}</DialogTitle>
        <DialogDescription>{copy.description}</DialogDescription>
      </DialogHeader>

      <div className="grid justify-items-center gap-3 rounded-lg bg-mist-50 px-4 py-5">
        <div className="flex w-full items-baseline justify-between gap-3">
          <p id={`${ids}-label`} className="text-sm font-bold text-ink">
            {label}
          </p>
          {steps.length > 1 && (
            <p className="text-xs text-ink-muted tabular-nums">
              {PASSCODE_COPY.step(stepIndex + 1, steps.length)}
            </p>
          )}
        </div>
        <PasscodeInput
          key={step}
          ref={input}
          labelledBy={`${ids}-label`}
          describedBy={`${ids}-status`}
          disabled={!supported || waiting}
          invalid={invalid}
          onChange={(code) => {
            setTyped(code)
            if (code) setInvalid(false)
          }}
          onComplete={(code) => {
            if (autoSubmit) void submit(code)
          }}
        />
        {/* The countdown ticks every second, so it is not a live region; the wait is announced once below. */}
        <p
          id={`${ids}-status`}
          aria-live={waiting ? 'off' : 'polite'}
          className={cn(
            'min-h-5 w-full text-center text-sm',
            status ? (waiting || !supported ? 'text-warning' : 'text-danger') : 'text-ink-muted',
          )}
        >
          {status ?? (step === 'choose' && mode === 'set' ? PASSCODE_COPY.hint : '')}
        </p>
        <p className="sr-only" aria-live="polite">
          {waiting ? LOCK_COPY.waitAnnouncement : ''}
        </p>
      </div>

      <DialogFooter className="mt-0">
        <Button type="button" variant="secondary" onClick={onCancel}>
          {PASSCODE_COPY.cancel}
        </Button>
        <Button
          type="submit"
          loading={busy}
          disabled={!supported || waiting || typed.length !== PASSCODE_LENGTH}
        >
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  )
}
