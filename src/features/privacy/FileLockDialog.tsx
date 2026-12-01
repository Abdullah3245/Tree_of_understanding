// src/features/privacy/FileLockDialog.tsx — lock a file with a password, unlock it for this tab, remove the lock, or
// remove it without the password ("Forgot password?"). A Radix dialog: focus is trapped inside, Escape closes it, and
// focus goes back where it was. Passwords live only in this component's state and the action arguments.
import { forwardRef, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Eye, EyeOff, LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FieldError, FieldHint, Input, Label } from '@/components/ui/input'
import type { FilePath } from '@/lib/model/types'
import { splitPath } from '@/lib/model/paths'
import {
  forgetFileLock,
  forgetNeedsPasscode,
  lockFile,
  removeFileLock,
  unlockFile,
  type FileLockCheck,
} from '@/lib/privacy/fileLock'
import type { PasscodeCheck } from '@/lib/privacy/lock'
import { PASSCODE_LENGTH, isPasscodeSupported, isValidFilePassword } from '@/lib/privacy/passcode'
import { useFile } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'
import { useReturnFocus } from '@/app/useReturnFocus'
import { FILE_LOCK_COPY as COPY, LOCK_COPY, formatWait } from '@/features/privacy/copy'
import {
  closeFileLockDialog,
  useFileLockDialog,
  type FileLockDialogMode,
} from '@/features/privacy/fileLockDialogStore'
import { PasscodeInput, type PasscodeInputHandle } from '@/features/privacy/PasscodeInput'
import { useCountdown } from '@/features/privacy/useCountdown'

/** Mounted once (the shell's DialogHost; tests render it next to the component under test). */
export function FileLockDialogHost() {
  const request = useFileLockDialog((s) => s.request)
  const open = useFileLockDialog((s) => s.open)
  const entry = useFile(request?.path)
  const returnFocus = useReturnFocus(open)
  const name = entry?.name ?? (request ? splitPath(request.path).name : '')
  return (
    <Dialog open={open && !!request} onOpenChange={(next) => !next && closeFileLockDialog()}>
      <DialogContent size="sm" onCloseAutoFocus={returnFocus}>
        {request && (
          <FileLockFlow
            key={request.session}
            path={request.path}
            name={entry ? name : 'this file'}
            initialMode={request.mode}
            onDone={closeFileLockDialog}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

interface FlowProps {
  path: FilePath
  name: string
  initialMode: FileLockDialogMode
  onDone(): void
}

function FileLockFlow({ path, name, initialMode, onDone }: FlowProps) {
  const [mode, setMode] = useState(initialMode)
  // "Back" from the forgot step returns to the step that offered it.
  const [before, setBefore] = useState<FileLockDialogMode>(initialMode === 'forgot' ? 'unlock' : initialMode)
  const toForgot = () => {
    setBefore(mode)
    setMode('forgot')
  }
  return mode === 'lock' ? (
    <LockForm path={path} name={name} onDone={onDone} />
  ) : mode === 'forgot' ? (
    <ForgotForm path={path} onDone={onDone} onBack={() => setMode(before)} />
  ) : (
    <PasswordCheckForm key={mode} path={path} name={name} mode={mode} onDone={onDone} onForgot={toForgot} />
  )
}

/* ── lock: a new password, twice ── */
function LockForm({ path, name, onDone }: { path: FilePath; name: string; onDone(): void }) {
  const ids = useId()
  const supported = isPasscodeSupported()
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState<{ password?: string; again?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  const first = useRef<HTMLInputElement>(null)
  const second = useRef<HTMLInputElement>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy || !supported) return
    if (!isValidFilePassword(password)) {
      setErrors({ password: COPY.tooShort })
      return first.current?.focus()
    }
    if (password !== again) {
      setErrors({ again: COPY.mismatch })
      return second.current?.focus()
    }
    setErrors({})
    setBusy(true)
    try {
      if (await lockFile(path, password)) return onDone()
      setErrors({ form: COPY.failed })
    } catch {
      setErrors({ form: COPY.failed })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-5" noValidate data-file-lock-step="lock">
      <DialogHeader>
        <DialogTitle>{COPY.lock.title}</DialogTitle>
        <DialogDescription>{COPY.lock.description(name)}</DialogDescription>
      </DialogHeader>
      <ScopeLine />
      <div className="grid gap-4">
        <PasswordField
          id={`${ids}-password`}
          ref={first}
          label={COPY.password}
          value={password}
          show={show}
          autoComplete="new-password"
          autoFocus
          hint={COPY.hint}
          error={errors.password}
          disabled={!supported}
          onChange={(v) => {
            setPassword(v)
            if (errors.password) setErrors({})
          }}
        />
        <PasswordField
          id={`${ids}-again`}
          ref={second}
          label={COPY.confirm}
          value={again}
          show={show}
          autoComplete="new-password"
          error={errors.again}
          disabled={!supported}
          onChange={(v) => {
            setAgain(v)
            if (errors.again) setErrors({})
          }}
        />
        <ShowToggle show={show} onToggle={() => setShow((s) => !s)} />
      </div>
      {(!supported || errors.form) && (
        <Status tone="danger">{!supported ? COPY.unsupported : errors.form}</Status>
      )}
      <DialogFooter className="mt-0">
        <Button type="button" variant="secondary" onClick={onDone}>
          {COPY.cancel}
        </Button>
        <Button type="submit" loading={busy} disabled={!supported}>
          <LockKeyhole aria-hidden="true" strokeWidth={1.75} />
          {COPY.lock.submit}
        </Button>
      </DialogFooter>
    </form>
  )
}

/* ── unlock / remove: the file's password, throttled ── */
function PasswordCheckForm({
  path,
  name,
  mode,
  onDone,
  onForgot,
}: {
  path: FilePath
  name: string
  mode: 'unlock' | 'remove'
  onDone(): void
  onForgot(): void
}) {
  const ids = useId()
  const supported = isPasscodeSupported()
  const copy = mode === 'unlock' ? COPY.unlock : COPY.remove
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [retryAt, setRetryAt] = useState(0)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const remaining = useCountdown(retryAt)
  const waiting = remaining > 0

  // The field opens again (and takes focus) when a wait ends.
  useEffect(() => {
    if (!waiting) input.current?.focus()
  }, [waiting])

  const refused = (check: Exclude<FileLockCheck, { ok: true }>) => {
    if (check.reason === 'busy') return
    if (check.reason === 'none') return onDone() // the lock is gone (Undo, another tab): nothing to ask
    setPassword('')
    if (check.retryAt > Date.now()) {
      setRetryAt(check.retryAt)
      setError(null)
      return
    }
    setError(COPY.wrong(check.attemptsLeft))
    input.current?.focus()
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy || waiting || !supported) return
    if (!password) {
      setError(COPY.empty)
      return input.current?.focus()
    }
    setBusy(true)
    try {
      const check =
        mode === 'unlock' ? await unlockFile(path, password) : await removeFileLock(path, password)
      if (check.ok) return onDone()
      refused(check)
    } finally {
      setBusy(false)
    }
  }

  const status = !supported ? COPY.unsupported : waiting ? LOCK_COPY.wait(formatWait(remaining)) : error

  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-5" noValidate data-file-lock-step={mode}>
      <DialogHeader>
        <DialogTitle>{copy.title}</DialogTitle>
        <DialogDescription>{copy.description(name)}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <PasswordField
          id={`${ids}-password`}
          ref={input}
          label={COPY.password}
          value={password}
          show={show}
          autoComplete="current-password"
          autoFocus
          invalid={!!error}
          describedBy={`${ids}-status`}
          disabled={!supported || waiting}
          onChange={(v) => {
            setPassword(v)
            if (error) setError(null)
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ShowToggle show={show} onToggle={() => setShow((s) => !s)} />
          <Button type="button" variant="link" size="sm" onClick={onForgot}>
            {COPY.forgot}
          </Button>
        </div>
      </div>
      {/* The countdown ticks every second, so it is not a live region; the wait is announced once below. */}
      <Status id={`${ids}-status`} tone={waiting ? 'warning' : 'danger'} live={!waiting}>
        {status}
      </Status>
      <p className="sr-only" aria-live="polite">
        {waiting ? COPY.waitAnnouncement : ''}
      </p>
      <DialogFooter className="mt-0">
        <Button type="button" variant="secondary" onClick={onDone}>
          {COPY.cancel}
        </Button>
        <Button
          type="submit"
          variant={mode === 'remove' ? 'destructive' : 'default'}
          loading={busy}
          disabled={!supported || waiting}
        >
          {copy.submit}
        </Button>
      </DialogFooter>
    </form>
  )
}

/* ── forgot: the workspace passcode, or an explicit confirmation when none is set ── */
function ForgotForm({ path, onDone, onBack }: { path: FilePath; onDone(): void; onBack(): void }) {
  const ids = useId()
  const needsPasscode = forgetNeedsPasscode()
  const passcode = useRef<PasscodeInputHandle>(null)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [retryAt, setRetryAt] = useState(0)
  const [busy, setBusy] = useState(false)
  const remaining = useCountdown(retryAt)
  const waiting = remaining > 0

  useEffect(() => {
    if (needsPasscode && !waiting) passcode.current?.focus()
  }, [needsPasscode, waiting])

  const refused = (check: Exclude<PasscodeCheck, { ok: true }>) => {
    if (check.reason === 'busy') return
    setTyped('')
    if (check.retryAt > Date.now()) {
      setRetryAt(check.retryAt)
      setError(null)
      passcode.current?.clear()
      return
    }
    setError(COPY.forgotFlow.wrongPasscode(check.attemptsLeft))
    passcode.current?.reject()
  }

  const submit = async (code: string | null) => {
    if (busy || waiting) return
    if (needsPasscode && code?.length !== PASSCODE_LENGTH) return
    setBusy(true)
    try {
      const check = await forgetFileLock(path, code)
      if (check.ok) return onDone()
      refused(check)
    } finally {
      setBusy(false)
    }
  }

  const status = waiting ? LOCK_COPY.wait(formatWait(remaining)) : error

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void submit(needsPasscode ? typed : null)
      }}
      className="grid gap-5"
      data-file-lock-step="forgot"
    >
      <DialogHeader>
        <DialogTitle>{COPY.forgotFlow.title}</DialogTitle>
        <DialogDescription>{COPY.forgotFlow.body}</DialogDescription>
      </DialogHeader>
      {needsPasscode ? (
        <div className="grid justify-items-center gap-3 rounded-lg bg-mist-50 px-4 py-5">
          <div className="w-full">
            <p id={`${ids}-label`} className="text-sm font-bold text-ink">
              {COPY.forgotFlow.passcodeLabel}
            </p>
            <p className="text-sm text-ink-muted">{COPY.forgotFlow.withPasscode}</p>
          </div>
          <PasscodeInput
            ref={passcode}
            labelledBy={`${ids}-label`}
            describedBy={`${ids}-status`}
            disabled={waiting}
            invalid={!!error}
            onChange={(code) => {
              setTyped(code)
              if (code) setError(null)
            }}
            onComplete={(code) => void submit(code)}
          />
          <Status id={`${ids}-status`} tone={waiting ? 'warning' : 'danger'} live={!waiting} center>
            {status}
          </Status>
        </div>
      ) : (
        <p className="rounded-lg bg-mist-50 px-4 py-3 text-sm text-ink">{COPY.forgotFlow.withoutPasscode}</p>
      )}
      <DialogFooter className="mt-0">
        <Button type="button" variant="secondary" onClick={onBack}>
          {COPY.back}
        </Button>
        <Button
          type="submit"
          variant="destructive"
          loading={busy}
          disabled={waiting || (needsPasscode && typed.length !== PASSCODE_LENGTH)}
        >
          {COPY.forgotFlow.submit}
        </Button>
      </DialogFooter>
    </form>
  )
}

/* ── parts ── */
function ScopeLine() {
  return (
    <p className="flex items-start gap-2.5 rounded-lg bg-mist-50 px-3.5 py-3 text-sm text-ink">
      <LockKeyhole className="mt-0.5 size-4 shrink-0 text-blue-600" strokeWidth={1.75} aria-hidden="true" />
      <span>{COPY.scope}</span>
    </p>
  )
}

interface PasswordFieldProps {
  id: string
  label: string
  value: string
  show: boolean
  autoComplete: 'new-password' | 'current-password'
  onChange(value: string): void
  hint?: string
  error?: string
  invalid?: boolean
  describedBy?: string
  disabled?: boolean
  autoFocus?: boolean
}

const PasswordField = forwardRef<HTMLInputElement, PasswordFieldProps>(function PasswordField(
  { id, label, value, show, autoComplete, onChange, hint, error, invalid, describedBy, disabled, autoFocus },
  ref,
) {
  const described = [hint && `${id}-hint`, error && `${id}-error`, describedBy].filter(Boolean).join(' ')
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        ref={ref}
        type={show ? 'text' : 'password'}
        value={value}
        autoComplete={autoComplete}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        autoFocus={autoFocus}
        disabled={disabled}
        aria-invalid={error || invalid ? true : undefined}
        aria-describedby={described || undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint && !error && <FieldHint id={`${id}-hint`}>{hint}</FieldHint>}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  )
})

function ShowToggle({ show, onToggle }: { show: boolean; onToggle(): void }) {
  const Icon = show ? EyeOff : Eye
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-pressed={show}
      className="-ml-2 justify-self-start text-ink-muted"
      onClick={onToggle}
    >
      <Icon aria-hidden="true" strokeWidth={1.75} />
      {COPY.show}
    </Button>
  )
}

function Status({
  id,
  tone,
  live = true,
  center = false,
  children,
}: {
  id?: string
  tone: 'danger' | 'warning'
  live?: boolean
  center?: boolean
  children: ReactNode
}) {
  return (
    <p
      id={id}
      aria-live={live ? 'polite' : 'off'}
      className={cn(
        'min-h-5 text-sm',
        center && 'w-full text-center',
        children ? (tone === 'warning' ? 'text-warning' : 'text-danger') : 'text-ink-muted',
      )}
    >
      {children}
    </p>
  )
}
