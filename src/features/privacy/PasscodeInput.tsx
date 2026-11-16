// src/features/privacy/PasscodeInput.tsx — four one-digit boxes (plan 50 §3.3, port of seed authentication-6).
// Typing advances, paste spreads, Backspace clears this box else the previous one, ← → move, non-digits are ignored.
// The digits live only in this component's state and in the onChange / onComplete arguments: never logged or stored.
import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from 'react'
import { useAnimate, useReducedMotion } from 'motion/react'
import { PASSCODE_LENGTH } from '@/lib/privacy/passcode'
import { cn } from '@/lib/utils'
import { PASSCODE_COPY } from '@/features/privacy/copy'

export interface PasscodeInputHandle {
  /** Focuses the first empty box (the last box when all are filled). */
  focus(): void
  clear(): void
  /** A wrong code: clear, focus box 1 and shake (no shake under reduced motion). */
  reject(): void
}
export interface PasscodeInputProps {
  onComplete(code: string): void
  /** Every change, including partial codes (the dialog enables its submit button at 4 digits). */
  onChange?(code: string): void
  disabled?: boolean
  invalid?: boolean
  /** id of the visible text that names the group. */
  labelledBy: string
  describedBy?: string
  className?: string
}

const EMPTY: readonly string[] = Array.from({ length: PASSCODE_LENGTH }, () => '')
const SHAKE = { x: [0, -6, 6, -4, 4, 0] }

export const PasscodeInput = forwardRef<PasscodeInputHandle, PasscodeInputProps>(function PasscodeInput(
  { onComplete, onChange, disabled = false, invalid = false, labelledBy, describedBy, className },
  ref,
) {
  const [digits, setDigitsState] = useState<readonly string[]>(EMPTY)
  const latest = useRef<readonly string[]>(EMPTY) // read synchronously by key handlers fired in one tick
  const boxes = useRef<Array<HTMLInputElement | null>>([])
  const [scope, animate] = useAnimate<HTMLDivElement>()
  const reduced = useReducedMotion()

  const focusBox = (i: number) => {
    const box = boxes.current[Math.max(0, Math.min(PASSCODE_LENGTH - 1, i))]
    box?.focus()
    box?.select()
  }
  const firstEmpty = () => {
    const i = latest.current.findIndex((d) => d === '')
    return i === -1 ? PASSCODE_LENGTH - 1 : i
  }
  const commit = (next: readonly string[]) => {
    latest.current = next
    setDigitsState(next)
    const code = next.join('')
    onChange?.(code)
    if (code.length === PASSCODE_LENGTH) onComplete(code)
  }
  const clear = useCallback(() => {
    latest.current = EMPTY
    setDigitsState(EMPTY)
    onChange?.('')
  }, [onChange])

  useImperativeHandle(
    ref,
    () => ({
      focus: () => focusBox(firstEmpty()),
      clear,
      reject: () => {
        clear()
        focusBox(0)
        if (!reduced && scope.current) void animate(scope.current, SHAKE, { duration: 0.28, ease: 'easeOut' })
      },
    }),
    [animate, clear, reduced, scope],
  )

  /** Writes digits from box `from` onwards (paste, autofill) and focuses the next empty box. */
  const spread = (from: number, text: string) => {
    const incoming = text.replace(/\D/g, '').split('')
    if (incoming.length === 0) return
    const next = [...latest.current]
    let i = from
    for (const d of incoming) {
      if (i >= PASSCODE_LENGTH) break
      next[i++] = d
    }
    commit(next)
    focusBox(Math.min(i, PASSCODE_LENGTH - 1))
  }

  const onKeyDown = (i: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return // ⌘V, ⌘⇧L, browser shortcuts
    const key = e.key
    if (/^\d$/.test(key)) {
      e.preventDefault()
      const next = [...latest.current]
      next[i] = key
      commit(next)
      if (i < PASSCODE_LENGTH - 1) focusBox(i + 1)
      return
    }
    if (key === 'Backspace') {
      e.preventDefault()
      const next = [...latest.current]
      if (next[i]) {
        next[i] = ''
        commit(next)
      } else if (i > 0) {
        next[i - 1] = ''
        commit(next)
        focusBox(i - 1)
      }
      return
    }
    if (key === 'Delete') {
      e.preventDefault()
      const next = [...latest.current]
      next[i] = ''
      commit(next)
      return
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      e.preventDefault()
      focusBox(i + (key === 'ArrowLeft' ? -1 : 1))
      return
    }
    if (key === 'Home' || key === 'End') {
      e.preventDefault()
      focusBox(key === 'Home' ? 0 : PASSCODE_LENGTH - 1)
      return
    }
    if (key.length === 1) e.preventDefault() // letters, spaces, punctuation: ignored
  }

  const onPaste = (i: number) => (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault()
    spread(i, e.clipboardData.getData('text'))
  }

  return (
    <div
      ref={scope}
      role="group"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      data-slot="passcode-input"
      className={cn('flex items-center justify-center gap-3', className)}
    >
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={(el) => {
            boxes.current[i] = el
          }}
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          value={digit}
          disabled={disabled}
          aria-label={PASSCODE_COPY.digit(i + 1)}
          aria-invalid={invalid || undefined}
          data-filled={digit ? 'true' : undefined}
          onKeyDown={onKeyDown(i)}
          onPaste={onPaste(i)}
          // Autofill, IME, inserted text and mobile keyboards that skip keydown: spread whatever digits arrived
          // (no maxLength, so a 4-digit insert reaches every box), minus the digit this box already held.
          onChange={(e) => {
            const value = e.target.value
            const held = latest.current[i]
            spread(i, held && value.length > 1 ? value.replace(held, '') : value)
          }}
          onFocus={(e) => e.currentTarget.select()}
          className={cn(
            // No outline-none: the global focus ring stays visible even while the red "wrong code" border is shown.
            'h-16 w-14 rounded-lg border border-input bg-surface text-center font-display text-3xl text-ink caret-blue-600 shadow-xs transition-colors',
            'hover:border-mist-700 focus-visible:border-blue-600 data-filled:border-mist-700 data-filled:bg-mist-50',
            'disabled:cursor-not-allowed disabled:bg-mist-100 disabled:opacity-60',
            'aria-invalid:border-danger aria-invalid:hover:border-danger',
          )}
        />
      ))}
    </div>
  )
})
