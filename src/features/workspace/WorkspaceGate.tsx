// src/features/workspace/WorkspaceGate.tsx — the full-screen "Reading {folder}" card shown while a newly picked folder is
// listed and indexed (plan 60 §6.6). It appears only when that takes longer than 400 ms (a fast folder just gets the
// "Opened {folder}" toast), stays at least 600 ms once shown so it never flashes, and closes when the index is built;
// reading text for search continues in the status bar. Mount once, anywhere (AppShell). Reads `activity` from the store.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Circle, CircleCheck, LoaderCircle } from 'lucide-react'
import { AnimatedNumber } from '@/components/ui/animated-number'
import { BrandMark } from '@/components/ui/brand-mark'
import { DottedBackdrop } from '@/components/ui/dotted-backdrop'
import { Progress } from '@/components/ui/progress'
import { RevealText } from '@/components/ui/reveal-text'
import { plural } from '@/lib/copy'
import { useAppStore, type WorkspaceActivity } from '@/lib/store'
import { cn } from '@/lib/utils'
import { GATE } from '@/features/workspace/copy'
import { isIndexing, type IndexStatusLike } from '@/features/workspace/indexStatus'

export const GATE_DELAY_MS = 400
export const GATE_MIN_VISIBLE_MS = 600

export interface WorkspaceGateProps {
  /** Optional search status (`useSearchStatus()`): fills step 3 if text reading starts while the gate is still up. */
  search?: IndexStatusLike
}

type StepState = 'done' | 'active' | 'waiting'
interface Snapshot {
  name: string
  phase: WorkspaceActivity['phase'] | 'done'
  found: number
  concepts: number
  maps: number
}

const snapshotOf = (a: WorkspaceActivity): Snapshot => ({
  name: a.name,
  phase: a.phase,
  found: a.found,
  concepts: 0,
  maps: 0,
})

/** Keeps the last 'open' activity (the store clears it the moment the folder is mounted) plus the final counts. */
function useGateState(): { visible: boolean; snap: Snapshot | null } {
  const [snap, setSnap] = useState<Snapshot | null>(() => {
    const a = useAppStore.getState().activity
    return a?.kind === 'open' ? snapshotOf(a) : null
  })
  const [visible, setVisible] = useState(false)
  const shownAt = useRef(0)

  // Follow the activity; when it ends, mark the snapshot done with the counts of the index that was just loaded.
  // A successful open hydrates a new `source` before it clears the activity; an unchanged source means the folder could
  // not be read: close at once (the dialog or a toast explains why) instead of claiming an index was built.
  const sourceAtStart = useRef(useAppStore.getState().source)
  useEffect(
    () =>
      useAppStore.subscribe((s, prev) => {
        if (s.activity === prev.activity) return
        const a = s.activity?.kind === 'open' ? s.activity : null
        if (a) {
          if (prev.activity?.kind !== 'open') sourceAtStart.current = prev.source
          setSnap(snapshotOf(a))
        } else if (prev.activity?.kind === 'open') {
          if (s.source === sourceAtStart.current) {
            setVisible(false)
            setSnap(null)
            return
          }
          setSnap((p) =>
            p && p.phase !== 'done'
              ? { ...p, phase: 'done', concepts: s.index.concepts.length, maps: s.index.maps.length }
              : p,
          )
        }
      }),
    [],
  )

  const active = snap !== null && snap.phase !== 'done'
  // Show after GATE_DELAY_MS of continuous work.
  useEffect(() => {
    if (!active) return
    const t = setTimeout(() => {
      shownAt.current = performance.now()
      setVisible(true)
    }, GATE_DELAY_MS)
    return () => clearTimeout(t)
  }, [active])
  // Hide once the work is done, but never before GATE_MIN_VISIBLE_MS on screen.
  useEffect(() => {
    if (active || !visible) return
    const left = Math.max(0, GATE_MIN_VISIBLE_MS - (performance.now() - shownAt.current))
    const t = setTimeout(() => setVisible(false), left)
    return () => clearTimeout(t)
  }, [active, visible])

  return { visible: visible && snap !== null, snap }
}

export function WorkspaceGate({ search }: WorkspaceGateProps = {}) {
  const { visible, snap } = useGateState()
  const reduced = useReducedMotion()
  return (
    <AnimatePresence>
      {visible && snap && (
        <motion.div
          key="workspace-gate"
          className="fixed inset-0 z-(--z-dialog) flex items-center justify-center p-6"
          initial={reduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={
            reduced
              ? { opacity: 0, transition: { duration: 0 } }
              : { opacity: 0, transition: { duration: 0.2 } }
          }
          transition={{ duration: 0.18 }}
        >
          <DottedBackdrop />
          <GateCard snap={snap} search={search} />
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function GateCard({ snap, search }: { snap: Snapshot; search?: IndexStatusLike }) {
  const cardRef = useRef<HTMLDivElement>(null)
  // The page behind is about to be replaced: take focus so nothing behind can be operated, and announce the card.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    cardRef.current?.focus({ preventScroll: true })
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])

  const listing: StepState = snap.phase === 'listing' ? 'active' : 'done'
  const indexing: StepState =
    snap.phase === 'listing' ? 'waiting' : snap.phase === 'indexing' ? 'active' : 'done'
  const reading = !!search && isIndexing(search)
  const readingState: StepState = snap.phase === 'done' && reading ? 'active' : 'waiting'

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-gate-title"
      aria-describedby="workspace-gate-lede"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Tab') e.preventDefault() // nothing to operate in here, and nothing behind may take focus
      }}
      data-testid="workspace-gate"
      className="relative w-full max-w-[480px] rounded-xl bg-surface p-8 shadow-lg outline-none"
    >
      <BrandMark size={32} />
      <RevealText
        as="h2"
        id="workspace-gate-title"
        text={GATE.title(snap.name)}
        className="mt-4 font-display text-3xl text-ink"
      />
      <p id="workspace-gate-lede" className="mt-1 text-sm text-ink-muted">
        {GATE.lede}
      </p>
      <ol className="mt-6 grid gap-4" aria-live="polite">
        <Step state={listing} title={GATE.steps.listing}>
          {listing === 'active' && snap.found === 0 ? (
            GATE.listingNow
          ) : (
            <>
              <AnimatedNumber value={snap.found} />
              <span>&nbsp;{snap.found === 1 ? 'file' : 'files'} found</span>
            </>
          )}
        </Step>
        <Step state={indexing} title={GATE.steps.indexing}>
          {indexing === 'done'
            ? GATE.indexed(snap.concepts, snap.maps)
            : indexing === 'active'
              ? GATE.indexingNow
              : GATE.waiting}
        </Step>
        <Step state={readingState} title={GATE.steps.reading}>
          {reading && search && snap.phase === 'done' ? (
            <span className="grid gap-1.5">
              <span className="tabular-nums">{GATE.readingNow(search.done, search.total)}</span>
              <Progress label={GATE.steps.reading} value={search.done} max={search.total || 1} />
            </span>
          ) : (
            GATE.readingLater
          )}
        </Step>
      </ol>
      <span className="sr-only" aria-live="polite">
        {snap.phase === 'done' ? `${plural(snap.found, 'file')} ready.` : ''}
      </span>
    </div>
  )
}

function Step({ state, title, children }: { state: StepState; title: string; children: ReactNode }) {
  const Icon = state === 'done' ? CircleCheck : state === 'active' ? LoaderCircle : Circle
  return (
    <li
      className="flex items-start gap-3"
      data-state={state}
      aria-current={state === 'active' ? 'step' : undefined}
    >
      <Icon
        className={cn(
          'mt-0.5 size-5 shrink-0',
          state === 'done' && 'text-success',
          state === 'active' && 'animate-spin text-blue-600 motion-reduce:animate-none',
          state === 'waiting' && 'text-mist-400',
        )}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className={cn('text-sm font-bold', state === 'waiting' ? 'text-ink-muted' : 'text-ink')}>
          {title}
        </p>
        <div className="mt-0.5 flex text-xs text-ink-muted">{children}</div>
      </div>
    </li>
  )
}
