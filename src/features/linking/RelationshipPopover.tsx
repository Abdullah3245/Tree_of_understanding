// src/features/linking/RelationshipPopover.tsx — the relationship-label popover (R7). Mounted ONCE by the app shell.
// It renders while `pendingLink` is set: anchored at `pendingLink.anchor` (client pixels: a drop point, a node, a
// button) as a modal popover, or as a centred dialog when there is no anchor. Confirm → workspace.confirmLink(label);
// Cancel / X / Esc / outside click leave link mode completely. Focus goes back to whatever started the link (D26).
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link2, X } from 'lucide-react'
import { useReducedMotion } from 'motion/react'
import { useLocation, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { FileIcon } from '@/components/ui/file-icon'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { ProofLine } from '@/components/ui/proof-line'
import { getNodeClientRect } from '@/features/map'
import { LINKING, plural, PROOF } from '@/lib/copy'
import { splitPath } from '@/lib/model/paths'
import { MAX_LABEL_LENGTH, type Concept, type FileKind, type Id } from '@/lib/model/types'
import { workspace } from '@/lib/persist'
import { useAppStore, type PendingFile, type selectView } from '@/lib/store'
import { useView } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'
import { isMapView, PANEL_SWITCH_DELAY_MS } from './helpers'
import { freshSource, returnFocusToTrigger, useLinkFx } from './linkFx'
import { CUSTOM, resolveLabel, type Choice } from './relationship'
import { RelationshipChoices } from './RelationshipChoices'

interface SourceSummary {
  name: string
  kind: FileKind
  count: number
  outside: number
  /** Concepts the (single, inside) file will be in after this link; null when that is not one number. */
  conceptsAfter: number | null
}

function summarize(files: PendingFile[], conceptId: Id, view: ReturnType<typeof selectView>): SourceSummary {
  const first = files[0]
  const outside = files.filter((f) => f.status === 'outside').length
  if (!first) return { name: '', kind: 'other', count: 0, outside, conceptsAfter: null }
  const name = first.status === 'inside' ? splitPath(first.path).name : first.file.name
  const entry = first.status === 'inside' ? view.fileByPath.get(first.path) : undefined
  const kind: FileKind = entry?.kind ?? kindOfName(name)
  let conceptsAfter: number | null = null
  if (files.length === 1)
    conceptsAfter = entry ? entry.conceptIds.length + (entry.conceptIds.includes(conceptId) ? 0 : 1) : 1
  return { name, kind, count: files.length, outside, conceptsAfter }
}

function kindOfName(name: string): FileKind {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'pdf') return 'pdf'
  if (ext === 'md' || ext === 'markdown') return 'markdown'
  if (ext === 'docx') return 'docx'
  if (ext === 'pptx') return 'pptx'
  if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) return 'image'
  if (ext === 'txt') return 'text'
  return 'other'
}

/** Keeps the popover a little off every window edge. */
const COLLISION_PADDING = 12
/** About how tall the anchored popover is with its compact chips; used to pick a side it fits on. */
const POPOVER_EST_H = 420

type Side = 'top' | 'right' | 'bottom'
interface Placement {
  side: Side
  anchor: { current: { getBoundingClientRect(): DOMRect } }
}

const rectAnchor = (r: { left: number; top: number; width: number; height: number }) => ({
  current: {
    getBoundingClientRect: () =>
      ({
        x: r.left,
        y: r.top,
        left: r.left,
        top: r.top,
        right: r.left + r.width,
        bottom: r.top + r.height,
        width: r.width,
        height: r.height,
        toJSON: () => ({}),
      }) as DOMRect,
  },
})

/**
 * Where the popover opens. On the map it sits beside the target node (right, flipping left), so it never covers the
 * node it names and slides vertically to stay on screen. From a point (a Home "Link" button, a drop on a list) it opens
 * below when it fits, above when that fits, and otherwise beside the point, where Radix can shift it vertically.
 * Radix only shifts along the side's own edge, so "bottom" alone could never keep a tall popover on a short screen.
 */
function placementFor(point: { x: number; y: number } | null | undefined, conceptId: Id): Placement {
  const node = getNodeClientRect(conceptId)
  const vh = typeof window === 'undefined' ? 800 : window.innerHeight
  if (node && node.width > 0 && node.bottom > 0 && node.top < vh)
    return { side: 'right', anchor: rectAnchor(node) }
  const p = point ?? { x: 0, y: 0 }
  const need = POPOVER_EST_H + COLLISION_PADDING + 10
  const side: Side = vh - p.y >= need ? 'bottom' : p.y >= need ? 'top' : 'right'
  return { side, anchor: rectAnchor({ left: p.x, top: p.y, width: 0, height: 0 }) }
}

const proposalKeys = new WeakMap<object, number>()
let proposalCount = 0
/** A new key per proposal resets the form (label choice, custom text) every time the popover opens. */
function proposalKey(pending: object): number {
  let key = proposalKeys.get(pending)
  if (key === undefined) proposalKeys.set(pending, (key = ++proposalCount))
  return key
}

export function RelationshipPopover() {
  const pending = useAppStore((s) => s.pendingLink)
  const navigate = useNavigate()
  const location = useLocation()
  const here = useRef(location)
  useEffect(() => {
    here.current = location
  }, [location])
  // Lives in this always-mounted component: the layer below unmounts as soon as confirmLink clears pendingLink.
  const showConcept = useCallback(
    (target: Concept, delay: number) => {
      const scheduledAt = here.current.key
      const go = () => {
        const at = here.current
        // The user moved on meanwhile (another selection, Folders, search…): never pull them back to the target.
        if (delay > 0 && at.key !== scheduledAt) return
        if (!isMapView(at.pathname, at.search, target.mapId)) return
        const params = new URLSearchParams(at.search)
        params.set('concept', target.id)
        params.delete('file')
        navigate({ pathname: at.pathname, search: `?${params.toString()}` }, { replace: true })
      }
      if (delay > 0) setTimeout(go, delay)
      else go()
    },
    [navigate],
  )

  if (!pending) return null
  return <RelationshipLayer key={proposalKey(pending)} pending={pending} onLinked={showConcept} />
}

interface LayerProps {
  pending: NonNullable<ReturnType<typeof useAppStore.getState>['pendingLink']>
  onLinked(target: Concept, delay: number): void
}

/** What had focus when the popover opened (a Home "Link" button, a folder row), unless the link was started by a
 *  control that registered itself with noteLinkOrigin. Read once, before the popover moves focus into itself. */
function focusedElement(): HTMLElement | null {
  if (useLinkFx.getState().trigger) return null
  const el = document.activeElement
  return el instanceof HTMLElement && el !== document.body ? el : null
}

function RelationshipLayer({ pending, onLinked }: LayerProps) {
  const [opener] = useState(focusedElement)
  const view = useView()
  const sourceName = useAppStore((s) => s.source.name)
  const concept = view.conceptById.get(pending.conceptId)
  const summary = useMemo(() => summarize(pending.files, pending.conceptId, view), [pending, view])
  const [choice, setChoice] = useState<Choice>('related to')
  const [custom, setCustom] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const checkedRef = useRef<HTMLInputElement>(null)
  const titleId = useId()
  const descId = useId()
  const location = useLocation()
  const reduced = useReducedMotion()
  const closing = useRef<'cancel' | 'confirm' | null>(null)
  const [placement] = useState(() => placementFor(pending.anchor, pending.conceptId))

  // The concept vanished (deleted in another tab, undo): nothing to link to.
  useEffect(() => {
    if (!concept) useAppStore.getState().cancelLinking()
  }, [concept])

  const restoreFocus = useCallback(() => {
    if (returnFocusToTrigger()) return
    if (opener?.isConnected) opener.focus({ preventScroll: true })
  }, [opener])

  const cancel = useCallback(() => {
    if (busy) return
    closing.current = 'cancel'
    useAppStore.getState().cancelLinking()
    useLinkFx.getState().land()
    // After React has re-enabled the trigger (it is aria-disabled while link mode is on).
    setTimeout(restoreFocus, 0)
  }, [busy, restoreFocus])

  const label = resolveLabel(choice, custom)
  const customError =
    tried && choice === CUSTOM && label === null
      ? custom.trim()
        ? `Keep it under ${MAX_LABEL_LENGTH} characters.`
        : 'Write a label, or pick one of the suggestions.'
      : null

  const submit = async (e?: FormEvent) => {
    e?.preventDefault()
    setTried(true)
    if (!label || busy || !concept) return
    setBusy(true)
    const fx = useLinkFx.getState()
    const from = freshSource() ?? pending.anchor ?? null
    const target = concept
    const inMapView = isMapView(location.pathname, location.search, target.mapId)
    const willAnimate = !reduced && !!from && inMapView && !!getNodeClientRect(target.id)
    if (from && willAnimate) fx.arm(from, target.id)
    try {
      closing.current = 'confirm'
      await workspace.confirmLink(label)
    } catch (error) {
      closing.current = null
      useLinkFx.getState().land()
      setBusy(false)
      useAppStore.getState().pushToast({
        kind: 'error',
        message: `Couldn't link ${summary.count > 1 ? 'these files' : summary.name || 'the file'}. ${
          error instanceof Error && error.message ? error.message : 'Try again.'
        }`,
      })
      return
    }
    // confirmLink → markLinked cleared pendingLink, so this layer is unmounting. Show the target concept with its new
    // row (Jimmy's flow), after the thread has reached the node.
    if (inMapView) onLinked(target, willAnimate ? PANEL_SWITCH_DELAY_MS : 0)
    if (!willAnimate) useLinkFx.getState().land()
    setTimeout(restoreFocus, 0)
  }

  if (!concept) return null

  // `framed`: the anchored popover keeps its title and buttons fixed and scrolls only the choices when the window is
  // short (e.g. 200 % zoom); the centred dialog scrolls as a whole.
  const renderBody = (framed: boolean) => (
    <form onSubmit={submit} className={cn('flex flex-col', framed ? 'min-h-0 flex-1' : 'gap-4')} noValidate>
      <div
        className={cn(
          'flex flex-col gap-4',
          framed && 'min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-4',
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5 rounded-lg border border-line bg-muted px-3 py-2">
          <FileIcon kind={summary.kind} size={24} />
          <p className="min-w-0 truncate text-sm text-ink">
            <span className="font-bold">
              {summary.count > 1 ? plural(summary.count, 'file') : summary.name}
            </span>
            <span className="sr-only">. {LINKING.connectingTo(concept.name)}</span>
          </p>
        </div>
        <RelationshipChoices
          ref={checkedRef}
          value={choice}
          onValueChange={setChoice}
          custom={custom}
          onCustomChange={setCustom}
          customError={customError}
        />
        {summary.outside > 0 && (
          <p className="rounded-md bg-blue-50 px-3 py-2 text-xs text-ink">
            {summary.outside === 1 && summary.count === 1
              ? `${summary.name} is outside ${sourceName}. It will be copied once into Inbox/ and linked from there.`
              : `${plural(summary.outside, 'file')} ${summary.outside === 1 ? 'is' : 'are'} outside ${sourceName}. ${
                  summary.outside === 1 ? 'It' : 'They'
                } will be copied once into Inbox/ and linked from there.`}
          </p>
        )}
        <p className="text-xs text-ink-muted">
          <ProofLine
            {...(summary.conceptsAfter !== null ? PROOF.linkedCount(summary.conceptsAfter) : PROOF.noCopy)}
          />
        </p>
      </div>
      <div
        className={cn(
          'flex shrink-0 items-center justify-end gap-2 border-t border-line',
          framed ? 'px-5 py-3' : 'pt-4',
        )}
      >
        <Button type="button" variant="ghost" onClick={cancel} disabled={busy}>
          {LINKING.cancel}
        </Button>
        <Button
          type="submit"
          loading={busy}
          aria-disabled={choice === CUSTOM && label === null ? true : undefined}
        >
          <Link2 aria-hidden="true" strokeWidth={1.75} />
          {LINKING.submit}
        </Button>
      </div>
    </form>
  )

  const onOpenChange = (open: boolean) => {
    if (!open && closing.current === null) cancel()
  }
  const focusFirst = (e: Event) => {
    e.preventDefault()
    checkedRef.current?.focus()
  }
  const keepFocus = (e: Event) => e.preventDefault() // we return focus ourselves (restoreFocus)

  if (!pending.anchor) {
    return (
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent
          size="sm"
          closeLabel="Cancel linking"
          aria-describedby={descId}
          onOpenAutoFocus={focusFirst}
          onCloseAutoFocus={keepFocus}
          data-testid="relationship-popover"
        >
          <div className="flex flex-col gap-1.5 pr-10">
            <DialogTitle className="text-xl">{LINKING.popoverTitle(concept.name)}</DialogTitle>
            <DialogDescription id={descId}>{LINKING.popoverLede}</DialogDescription>
          </div>
          {renderBody(false)}
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <Popover open modal onOpenChange={onOpenChange}>
      <PopoverAnchor virtualRef={placement.anchor} />
      <PopoverContent
        side={placement.side}
        align="center"
        sideOffset={placement.side === 'right' ? 12 : 10}
        collisionPadding={COLLISION_PADDING}
        aria-labelledby={titleId}
        aria-describedby={descId}
        onOpenAutoFocus={focusFirst}
        onCloseAutoFocus={keepFocus}
        className="flex max-h-(--radix-popover-content-available-height) w-[360px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl p-0"
        data-testid="relationship-popover"
      >
        <div className="flex shrink-0 items-start gap-3 px-5 pt-5">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-display text-xl text-balance text-ink">
              {LINKING.popoverTitle(concept.name)}
            </h2>
            <p id={descId} className="mt-1 text-sm text-ink-muted">
              {LINKING.popoverLede}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            className="-mt-1 -mr-1"
            aria-label="Cancel linking"
            onClick={cancel}
            disabled={busy}
          >
            <X aria-hidden="true" strokeWidth={1.75} />
          </Button>
        </div>
        {renderBody(true)}
      </PopoverContent>
    </Popover>
  )
}
