// src/features/privacy/LockScreen.tsx — the lock screen (R11, plan 50 §3.3, plan 60 §6.8 visuals, PLAN D14).
// PrivacyGate renders it INSTEAD of the app, so nothing sits behind it. Not dismissible: Escape is swallowed in the
// capture phase, there is no outside to click, and Tab / focus never leave it. unlock() is the only way out.
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react'
import { motion, useIsPresent } from 'motion/react'
import { HardDrive, TriangleAlert } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { BrandMark } from '@/components/ui/brand-mark'
import { Button } from '@/components/ui/button'
import { DottedBackdrop } from '@/components/ui/dotted-backdrop'
import { RevealText } from '@/components/ui/reveal-text'
import { DURATION, EASE } from '@/lib/motion'
import { identityOf } from '@/lib/privacy/demo'
import { getThrottle, requestLocalReset, unlock } from '@/lib/privacy/lock'
import { useView } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'
import { ERASE_COPY, LOCK_COPY, formatWait } from '@/features/privacy/copy'
import { PasscodeInput, type PasscodeInputHandle } from '@/features/privacy/PasscodeInput'
import { useCountdown } from '@/features/privacy/useCountdown'

const FOCUSABLE = 'input:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

type Status = { kind: 'idle' } | { kind: 'wrong'; attemptsLeft: number }

export function LockScreen() {
  const view = useView()
  const identity = identityOf(view)
  const present = useIsPresent() // false while the exit fade runs after unlocking: stop trapping focus by then
  const root = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const input = useRef<PasscodeInputHandle>(null)
  const [screen, setScreen] = useState<'unlock' | 'erase'>('unlock')
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const [invalid, setInvalid] = useState(false) // red boxes after a wrong code, until the next digit is typed
  const [retryAt, setRetryAt] = useState(() => getThrottle().retryAt)
  const [busy, setBusy] = useState(false)
  const remaining = useCountdown(retryAt)
  const waiting = remaining > 0

  /** Back into the card: the first empty digit, or the first control when the digits are disabled. */
  const refocus = useCallback(() => {
    const el = root.current
    if (!el) return
    if (screen === 'unlock' && !waiting) input.current?.focus()
    else el.querySelector<HTMLElement>(FOCUSABLE)?.focus()
  }, [screen, waiting])

  // First focus, and again whenever the wait ends or the card switches.
  useEffect(() => {
    if (present) refocus()
  }, [present, refocus])

  // Escape does nothing, wherever it is pressed (window capture runs before every other listener).
  useEffect(() => {
    if (!present) return
    const swallow = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    window.addEventListener('keydown', swallow, { capture: true })
    return () => window.removeEventListener('keydown', swallow, { capture: true })
  }, [present])

  // Focus never rests outside the lock screen (a stray portal, the address bar, another window).
  useEffect(() => {
    if (!present) return
    const onFocusIn = (e: FocusEvent) => {
      if (root.current && e.target instanceof Node && !root.current.contains(e.target)) refocus()
    }
    const onWindowFocus = () => refocus()
    document.addEventListener('focusin', onFocusIn)
    window.addEventListener('focus', onWindowFocus)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      window.removeEventListener('focus', onWindowFocus)
    }
  }, [present, refocus])

  /** Tab and Shift+Tab cycle through the card's own controls, in DOM order. */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !root.current) return
    const items = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
    if (items.length === 0) return
    e.preventDefault()
    const at = items.indexOf(document.activeElement as HTMLElement)
    const next = at === -1 ? 0 : (at + (e.shiftKey ? -1 : 1) + items.length) % items.length
    items[next]!.focus()
  }

  /** The backdrop is not a way out: a press there only puts focus back in the card. */
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (card.current?.contains(e.target as Node)) return
    e.preventDefault()
    refocus()
  }
  /** A press on the backdrop or the card's text would move focus to <body> (focusin does not fire for that), so the
   *  mouse's default focus change is cancelled everywhere except on the card's own controls. */
  const onMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest?.(FOCUSABLE)) return
    e.preventDefault()
  }

  const submit = async (code: string) => {
    if (busy || waiting) return
    setBusy(true)
    try {
      const result = await unlock(code)
      if (result.ok) return // PrivacyGate swaps the app back in
      if (result.reason === 'busy') return
      if (result.retryAt > Date.now()) {
        setRetryAt(result.retryAt)
        setStatus({ kind: 'idle' })
        setInvalid(false)
        input.current?.clear()
        return
      }
      setStatus({ kind: 'wrong', attemptsLeft: result.attemptsLeft })
      setInvalid(true)
      input.current?.reject()
    } finally {
      setBusy(false)
    }
  }

  const message = waiting
    ? LOCK_COPY.wait(formatWait(remaining))
    : status.kind === 'wrong'
      ? LOCK_COPY.wrong(status.attemptsLeft)
      : ''

  return (
    <motion.div
      ref={root}
      data-lock-screen=""
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-title"
      aria-describedby="lock-desc"
      className="fixed inset-0 z-(--z-lock) grid place-items-center overflow-y-auto bg-mint p-6 text-ink"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.2, ease: EASE.in } }}
      transition={{ duration: DURATION.moderate, ease: EASE.out }}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onMouseDown={onMouseDown}
    >
      <DottedBackdrop />
      <motion.div
        ref={card}
        className="relative w-full max-w-100 rounded-xl border border-line bg-surface px-8 pt-9 pb-6 text-center shadow-lg"
        initial={{ y: 12 }}
        animate={{ y: 0 }}
        transition={{ duration: DURATION.moderate, ease: EASE.out }}
      >
        {/* The title stays the dialog's name on both cards (D14). */}
        <BrandMark size={40} className="mx-auto" />
        <RevealText
          as="h1"
          id="lock-title"
          text={LOCK_COPY.title}
          align="center"
          className="mt-5 font-display text-3xl text-ink"
        />

        {screen === 'unlock' ? (
          <>
            <div className="mt-4 inline-flex max-w-full items-center gap-2 rounded-full bg-mist-100 py-1 pr-3.5 pl-1">
              <Avatar name={identity.name} />
              <span className="truncate text-sm font-bold">{identity.name}</span>
            </div>
            <p id="lock-desc" className="mt-5 text-sm text-ink-muted">
              {LOCK_COPY.prompt}
            </p>
            <PasscodeInput
              ref={input}
              className="mt-4"
              labelledBy="lock-desc"
              describedBy="lock-status"
              disabled={waiting}
              invalid={invalid}
              onChange={(code) => {
                if (code) setInvalid(false)
              }}
              onComplete={(code) => void submit(code)}
            />
            {/* Wrong-code messages are read out as they appear. The countdown changes every second, so it is not a
                live region; the start of the wait is announced once by the hidden line below instead. */}
            <p
              id="lock-status"
              aria-live={waiting ? 'off' : 'polite'}
              className={cn(
                'mx-auto mt-3 mb-2 min-h-10 max-w-[32ch] text-sm',
                waiting ? 'text-warning' : 'text-danger',
              )}
            >
              {message}
            </p>
            <p className="sr-only" aria-live="polite">
              {waiting ? LOCK_COPY.waitAnnouncement : ''}
            </p>
            <Button variant="link" size="sm" onClick={() => setScreen('erase')}>
              {LOCK_COPY.forgot}
            </Button>
          </>
        ) : (
          <div className="mt-5 text-left">
            <div className="flex items-start gap-3 rounded-lg border border-warning-line bg-warning-soft p-4">
              <TriangleAlert
                className="mt-0.5 size-[18px] shrink-0 text-warning"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div>
                <h2 id="lock-desc" className="text-base font-bold text-ink">
                  {ERASE_COPY.title}
                </h2>
                <p className="mt-1 text-sm text-ink-muted">{ERASE_COPY.body}</p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setScreen('unlock')}>
                {ERASE_COPY.cancel}
              </Button>
              <Button variant="destructive" onClick={() => requestLocalReset()}>
                {ERASE_COPY.confirm}
              </Button>
            </div>
          </div>
        )}

        <p className="mt-6 flex items-center justify-center gap-1.5 border-t border-line pt-4 text-xs text-ink-muted">
          <HardDrive className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
          {LOCK_COPY.footer}
        </p>
      </motion.div>
    </motion.div>
  )
}
