// src/app/dialogs/HelpDialog.tsx — plan 60 §6.10 / plan 10 §4.16: Jimmy's study session in five steps, ticked off as
// they happen (useHelpTracker), with a way straight into the Algorithms map.
import * as React from 'react'
import { ArrowRight, Circle, CircleCheck, Sparkles } from 'lucide-react'
import { motion } from 'motion/react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Kbd } from '@/components/ui/kbd'
import { HELP_STEPS, useShellStore, type HelpStep } from '@/app/shellStore'
import { useReturnFocus } from '@/app/useReturnFocus'
import { listItem } from '@/lib/motion'
import { useAppStore } from '@/lib/store'
import { actions } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'

export interface ShellDialogProps {
  open: boolean
  onOpenChange(open: boolean): void
}

const B = ({ children }: { children: React.ReactNode }) => <strong className="font-bold">{children}</strong>

const STEP_TEXT: Record<HelpStep, React.ReactNode> = {
  selectBfs: (
    <>
      Open <B>Algorithms</B> and select <B>BFS</B>.
    </>
  ),
  openFile: (
    <>
      Open <B>BFS_shortest_paths.pdf</B> from its files.
    </>
  ),
  link: (
    <>
      Choose <B>Link to another concept</B>, then <B>Dijkstra</B>.
    </>
  ),
  undo: (
    <>
      Choose a relationship and link. Try <B>Undo</B>.
    </>
  ),
  folders: (
    <>
      Switch to <B>Folders</B> to find the same file under every concept it is linked to.
    </>
  ),
}

export const ALGORITHMS_MAP_ID = 'm_algorithms'

export function HelpDialog({ open, onOpenChange }: ShellDialogProps) {
  const navigate = useNavigate()
  const returnFocus = useReturnFocus(open)
  const progress = useShellStore((s) => s.helpProgress)
  const done = HELP_STEPS.filter((s) => progress[s]).length
  const target = useAppStore((s) =>
    s.index.maps.some((m) => m.id === ALGORITHMS_MAP_ID) ? ALGORITHMS_MAP_ID : (s.index.maps[0]?.id ?? null),
  )
  const targetName = useAppStore((s) => s.index.maps.find((m) => m.id === target)?.name ?? 'Algorithms')

  React.useEffect(() => {
    if (open && !useAppStore.getState().prefs.helpSeen) actions().setPrefs({ helpSeen: true })
  }, [open])

  const explore = () => {
    onOpenChange(false)
    navigate(target ? `/map/${encodeURIComponent(target)}` : '/')
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" onCloseAutoFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle>A small guide to big ideas.</DialogTitle>
          <DialogDescription>Follow Jimmy’s study session through every screen.</DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-3">
          <div
            role="progressbar"
            aria-label="Guide progress"
            aria-valuemin={0}
            aria-valuemax={HELP_STEPS.length}
            aria-valuenow={done}
            aria-valuetext={`${done} of ${HELP_STEPS.length} done`}
            className="h-1 flex-1 overflow-hidden rounded-full bg-mist-200"
          >
            <div
              className="h-full rounded-full bg-blue-600 transition-[width] duration-240 ease-out"
              style={{ width: `${(done / HELP_STEPS.length) * 100}%` }}
            />
          </div>
          <span className="shrink-0 text-xs font-bold text-ink-muted tabular-nums">
            {done} of {HELP_STEPS.length} done
          </span>
        </div>

        <ol className="flex flex-col">
          {HELP_STEPS.map((step, i) => {
            const isDone = progress[step]
            const Icon = isDone ? CircleCheck : Circle
            return (
              <motion.li
                key={step}
                {...listItem(i)}
                data-done={isDone || undefined}
                className="flex items-start gap-3 border-b border-line py-3 last:border-b-0"
              >
                <Icon
                  className={cn('mt-0.5 size-[18px] shrink-0', isDone ? 'text-success' : 'text-mist-400')}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="sr-only">{isDone ? 'Done: ' : `Step ${i + 1}: `}</span>
                <p
                  className={cn(
                    'text-sm text-ink',
                    isDone && 'text-ink-muted line-through decoration-mist-400',
                  )}
                >
                  {STEP_TEXT[step]}
                </p>
              </motion.li>
            )
          })}
        </ol>

        <div className="flex items-start gap-3 rounded-lg bg-muted p-4">
          <Sparkles
            className="mt-0.5 size-[18px] shrink-0 text-blue-600"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <p className="text-sm text-ink-muted">
            Try search and filters, drag a concept, add a map, drop a file, or simplify a larger map. Press{' '}
            <Kbd keys="mod+k" className="align-middle" /> to search and{' '}
            <Kbd keys="esc" className="align-middle" /> to close dialogs.
          </p>
        </div>

        <DialogFooter>
          <Button onClick={explore} disabled={!target}>
            Explore {targetName}
            <ArrowRight aria-hidden="true" strokeWidth={1.75} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
