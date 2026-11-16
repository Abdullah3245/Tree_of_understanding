// src/app/Toaster.tsx — plan 60 §5 toasts: centred at the bottom of the working column (between the sidebar and any
// docked side panel, as prototype screen 09) above the status bar, so a toast never covers the panel that just
// changed; at most 3 (the store keeps the newest
// three), newest in front. Each closes after its duration (6 s); every timer pauses while the stack is hovered or holds
// focus, and the stack fans out so each toast can be read and acted on. The Undo / Redo button shows only while its
// history entry is still the top of `past` / `future` (plan 20 §3), so it can never revert an unrelated edit.
import * as React from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ToastCard } from '@/components/ui/toast-card'
import { EASE, SPRING, exit } from '@/lib/motion'
import { useAppStore, type Toast } from '@/lib/store'
import { actions } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'
import { workColumnCentre } from '@/app/workColumn'

const GAP = 8
const PEEK = 10 // collapsed: each older toast peeks 10 px above the one in front
const SCALE_STEP = 0.04
const FALLBACK_H = 64
const TOAST_W = 380
const EDGE = 16

/** Re-measured whenever toasts appear and on resize, so the stack follows the sidebar and panel widths. */
function useWorkColumnCentre(active: boolean): number | null {
  const [centre, setCentre] = React.useState<number | null>(null)
  React.useLayoutEffect(() => {
    if (!active) return
    const update = () => setCentre(workColumnCentre())
    update()
    const main = document.getElementById('main')
    const observer = typeof ResizeObserver === 'function' && main ? new ResizeObserver(update) : null
    if (observer && main) {
      observer.observe(main)
      main.querySelectorAll('aside').forEach((a) => observer.observe(a))
    }
    window.addEventListener('resize', update)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [active])
  return centre
}

export function Toaster() {
  const toasts = useAppStore((s) => s.toasts)
  const topPast = useAppStore((s) => s.past.at(-1)?.id)
  const topFuture = useAppStore((s) => s.future.at(-1)?.id)
  const readOnly = useAppStore((s) => s.readOnly)
  const [hovered, setHovered] = React.useState(false)
  const [focused, setFocused] = React.useState(false)
  const [heights, setHeights] = React.useState<Record<number, number>>({})
  const expanded = hovered || focused
  const ordered = React.useMemo(() => [...toasts].reverse(), [toasts]) // newest first = front
  const centre = useWorkColumnCentre(toasts.length > 0)
  // Centred on the column, but never past either window edge.
  const left =
    centre === null
      ? null
      : Math.max(EDGE, Math.min(centre - TOAST_W / 2, window.innerWidth - TOAST_W - EDGE))

  // When the last toast goes, the pointer or focus may leave without an event: start the next stack unpaused.
  const [hadToasts, setHadToasts] = React.useState(toasts.length > 0)
  if (hadToasts !== toasts.length > 0) {
    setHadToasts(toasts.length > 0)
    if (toasts.length === 0) {
      setHovered(false)
      setFocused(false)
    }
  }

  const measure = React.useCallback((id: number, h: number) => {
    setHeights((prev) => (prev[id] === h ? prev : { ...prev, [id]: h }))
  }, [])

  const heightOf = (t: Toast) => heights[t.id] ?? FALLBACK_H
  const offsets: number[] = []
  let acc = 0
  for (const t of ordered) {
    offsets.push(acc)
    acc += heightOf(t) + GAP
  }
  const front = ordered[0]
  const stackHeight = !front
    ? 0
    : expanded
      ? acc - GAP
      : heightOf(front) + Math.min(ordered.length - 1, 2) * PEEK

  const canAct = (t: Toast) =>
    !readOnly &&
    t.historyId !== undefined &&
    ((t.action === 'undo' && topPast === t.historyId) || (t.action === 'redo' && topFuture === t.historyId))

  return (
    <section
      aria-label="Notifications"
      data-slot="toaster"
      data-expanded={expanded || undefined}
      className={cn(
        'pointer-events-none fixed bottom-[calc(var(--statusbar-h)+16px)] z-(--z-toast) w-[380px] max-w-[calc(100vw-32px)]',
        left === null && 'right-4',
      )}
      style={left === null ? undefined : { left }}
      data-placement={left === null ? 'corner' : 'column'}
    >
      <ol
        className="relative transition-[height] duration-180 ease-out"
        style={{ height: stackHeight }}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false)
        }}
      >
        <AnimatePresence initial={false}>
          {ordered.map((t, depth) => (
            <ToastItem
              key={t.id}
              toast={t}
              depth={depth}
              y={expanded ? -offsets[depth]! : -depth * PEEK}
              scale={expanded ? 1 : 1 - depth * SCALE_STEP}
              paused={expanded}
              canAct={canAct(t)}
              onMeasure={measure}
            />
          ))}
        </AnimatePresence>
      </ol>
    </section>
  )
}

interface ToastItemProps {
  toast: Toast
  depth: number
  y: number
  scale: number
  paused: boolean
  canAct: boolean
  onMeasure(id: number, height: number): void
}

const ToastItem = React.forwardRef<HTMLLIElement, ToastItemProps>(function ToastItem(
  { toast, depth, y, scale, paused, canAct, onMeasure },
  forwarded,
) {
  const remaining = React.useRef(toast.duration)
  const cardRef = React.useRef<HTMLDivElement>(null)

  // The timer: counts down only while not paused; a pause keeps what is left.
  React.useEffect(() => {
    if (paused || !Number.isFinite(toast.duration) || toast.duration <= 0) return
    const started = Date.now()
    const timer = window.setTimeout(() => actions().dismissToast(toast.id), Math.max(0, remaining.current))
    return () => {
      window.clearTimeout(timer)
      remaining.current -= Date.now() - started
    }
  }, [paused, toast.id, toast.duration])

  React.useLayoutEffect(() => {
    const el = cardRef.current
    if (!el) return
    const report = () => onMeasure(toast.id, el.offsetHeight || FALLBACK_H)
    report()
    if (typeof ResizeObserver !== 'function') return
    const ro = new ResizeObserver(report)
    ro.observe(el)
    return () => ro.disconnect()
  }, [toast.id, onMeasure])

  const onAction = () => {
    if (toast.action === 'undo') actions().undo()
    else if (toast.action === 'redo') actions().redo()
    actions().dismissToast(toast.id)
  }

  const hidden = depth > 2
  return (
    <motion.li
      ref={forwarded}
      data-toast-id={toast.id}
      data-depth={depth}
      className="absolute right-0 bottom-0 w-full origin-bottom"
      style={{ zIndex: 10 - depth }}
      initial={{ opacity: 0, y: y + 16, scale }}
      animate={{ opacity: hidden ? 0 : 1, y, scale }}
      exit={{ opacity: 0, y: y + 8, transition: exit('fast') }}
      transition={{ ...SPRING, opacity: { duration: 0.18, ease: EASE.out } }}
    >
      <ToastCard
        ref={cardRef}
        toast={toast}
        canAct={canAct}
        onAction={onAction}
        onDismiss={() => actions().dismissToast(toast.id)}
        className="w-full"
      />
    </motion.li>
  )
})
