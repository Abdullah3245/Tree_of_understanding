// src/features/file/FilePanel.tsx — one file, in place (plan 10 §4.8). Shared by the map's side panel, Folders and
// Library. It shows the file's real contents, the concepts it lives under, and the actions that never copy it: open
// the original, link it to another concept, star it, mark it private or a personal note, or lock it with a password
// (an in-app lock: the file on disk is never changed).
import { useEffect, useId, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import {
  ArrowLeft,
  Copy,
  EyeOff,
  ExternalLink,
  FileX2,
  FolderOpen,
  Link2,
  LockKeyhole,
  LockKeyholeOpen,
  Star,
  TriangleAlert,
} from 'lucide-react'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { EmptyState } from '@/components/ui/empty-state'
import { ProofLine } from '@/components/ui/proof-line'
import { Switch } from '@/components/ui/switch'
import { WithTooltip } from '@/components/ui/tooltip'
import { usePanelNav } from '@/features/concept/nav'
import { PanelNote, SectionHeading, TypeLine } from '@/features/concept/parts'
import { ConceptPicker } from '@/features/linking/ConceptPicker'
import { noteLinkOrigin, returnFocusToTrigger, useLinkFx } from '@/features/linking/linkFx'
import { EMPTY, LINKING, plural, PROOF } from '@/lib/copy'
import { formatBytes, formatRelative, kindLabel } from '@/lib/format'
import { splitPath } from '@/lib/model/paths'
import type { FilePath, Id } from '@/lib/model/types'
import { workspace } from '@/lib/persist'
import { canOpenFile, markFiles, PRIVACY_TOAST, relockFile } from '@/lib/privacy'
import { useAppStore } from '@/lib/store'
import { useFile, useView } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'
import { FILE_LOCK_COPY } from '@/features/privacy/copy'
import { openFileLockDialog } from '@/features/privacy/fileLockDialogStore'
import { PreviewCard } from './PreviewCard'
import type { PreviewDeps } from './preview'

export interface FilePanelProps {
  path: FilePath
  onBack(): void
  /** Test seam: how the preview reads the file. */
  previewDeps?: PreviewDeps
}

const MAP_PATH = /^\/map\/([^/]+)$/
/** The link button while link mode waits for a concept: a live instruction, not a faded control. */
const LINKING_WAIT = 'Choosing a concept…'

/** 0…1: how alike two file names are (Dice coefficient over letter pairs, extension and case ignored). */
function nameSimilarity(a: string, b: string): number {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  const pairs = (s: string) => {
    const out = new Map<string, number>()
    for (let i = 0; i < s.length - 1; i++) {
      const p = s.slice(i, i + 2)
      out.set(p, (out.get(p) ?? 0) + 1)
    }
    return out
  }
  const x = pairs(norm(a)),
    y = pairs(norm(b))
  let both = 0,
    total = 0
  for (const [p, n] of x) {
    both += Math.min(n, y.get(p) ?? 0)
    total += n
  }
  for (const n of y.values()) total += n
  return total === 0 ? 0 : (2 * both) / total
}

export function FilePanel({ path, onBack, previewDeps }: FilePanelProps) {
  const file = useFile(path)
  const view = useView()
  const demo = useAppStore((s) => s.prefs.demoMode)
  const readOnly = useAppStore((s) => s.readOnly)
  const linking = useAppStore((s) => s.linking)
  const candidates = useAppStore((s) => s.ambiguous[path])
  const { pathname, search } = useLocation()
  const [params] = useSearchParams()
  const { selectConcept } = usePanelNav()
  const [pickerOpen, setPickerOpen] = useState(false)
  const [opening, setOpening] = useState(false)
  const linkButton = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const ids = useId()

  // Opening a file swaps the whole panel: put focus on its title so keyboard and screen-reader users keep their place
  // (unless something inside the panel already has it, or focus lives elsewhere on purpose, e.g. in link mode).
  useEffect(() => {
    const active = document.activeElement
    if (!active || active === document.body) heading.current?.focus({ preventScroll: true })
  }, [path])

  const mapId = MAP_PATH.exec(pathname)?.[1] ?? null
  const onMap = !!mapId && new URLSearchParams(search).get('view') !== 'folders'
  const fromConcept = params.get('concept')
  const backConcept = fromConcept ? view.conceptById.get(fromConcept) : undefined
  const backLabel = backConcept ? `Back to ${backConcept.name}` : onMap ? 'Back to map' : 'Back to files'

  const linkingThis = !!linking?.paths.includes(path)

  // Lock changes are announced once (not on first render, not when another file opens).
  const lockState = !file?.hasLock ? 'none' : file.locked ? 'locked' : 'open'
  const [announced, setAnnounced] = useState<{ path: FilePath; state: string; message: string }>({
    path,
    state: lockState,
    message: '',
  })
  if (announced.path !== path) setAnnounced({ path, state: lockState, message: '' })
  else if (announced.state !== lockState)
    setAnnounced({
      path,
      state: lockState,
      message:
        lockState === 'locked'
          ? FILE_LOCK_COPY.announce.locked
          : lockState === 'open'
            ? FILE_LOCK_COPY.announce.unlocked
            : FILE_LOCK_COPY.announce.removed,
    })

  // Link mode ended without the relationship popover (Esc, the banner's Cancel): focus goes back to the button (D26).
  const wasLinking = useRef(false)
  useEffect(() => {
    const was = wasLinking.current
    wasLinking.current = linkingThis
    if (!was || linkingThis) return
    if (useAppStore.getState().pendingLink) return
    const active = document.activeElement
    if (!active || active === document.body || active === linkButton.current) returnFocusToTrigger()
    // Focus is somewhere the user put it on purpose: leave it, and drop the trigger so no later link reuses it.
    else useLinkFx.getState().setTrigger(null)
  }, [linkingThis])

  if (!file) {
    return (
      <div className="flex flex-col gap-4 px-6 pt-6 pb-8">
        <BackButton label={backLabel} onBack={onBack} />
        <EmptyState
          icon={demo ? EyeOff : FileX2}
          title={demo ? 'Hidden in Demo mode' : 'File not found'}
          body={demo ? PRIVACY_TOAST.hiddenFile : 'This file is not in your workspace any more.'}
        />
      </div>
    )
  }

  const { dir } = splitPath(file.path)
  const folder = dir || 'Workspace root'
  const meta = [
    kindLabel(file.kind),
    formatBytes(file.size),
    `Modified ${formatRelative(file.modified)}`,
    folder,
  ]
  const openable = canOpenFile(file)
  const linked = file.links
    .map((l) => ({ ...l, concept: view.conceptById.get(l.conceptId) }))
    .filter((l): l is typeof l & { concept: NonNullable<typeof l.concept> } => !!l.concept)

  const open = async () => {
    if (!openable) return
    setOpening(true)
    try {
      await workspace.openFile(file.path)
    } catch {
      useAppStore.getState().pushToast({
        kind: 'error',
        message: "Couldn't open this file. Check that it is still in your folder.",
      })
    } finally {
      setOpening(false)
    }
  }

  const startLink = (button: HTMLButtonElement) => {
    if (linkingThis || readOnly || file.missing) return
    if (onMap) {
      noteLinkOrigin(button)
      useAppStore.getState().startLinking([file.path])
    } else {
      useLinkFx.getState().setTrigger(button)
      setPickerOpen(true)
    }
  }

  const copyPath = async () => {
    try {
      await navigator.clipboard.writeText(file.path)
      useAppStore.getState().pushToast({ kind: 'success', message: 'Path copied.' })
    } catch {
      useAppStore.getState().pushToast({ kind: 'error', message: "Couldn't copy the path." })
    }
  }

  // A missing file can always be pointed at another one by hand: the matcher's candidates first, then files of the same
  // kind that nothing links to yet, closest name first.
  const relinkOptions = file.missing
    ? [
        ...new Set([
          ...(candidates ?? []),
          ...view.unlinked
            .filter((f) => f.kind === file.kind && f.path !== file.path)
            .map((f) => ({ path: f.path, score: nameSimilarity(f.name, file.name) }))
            .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
            .slice(0, 8)
            .map((f) => f.path),
        ]),
      ]
    : []

  const unlink = (conceptId: Id) => useAppStore.getState().unlinkFile(file.path, conceptId)
  const linkedHeading = `${ids}-linked`

  return (
    <div className="flex flex-col gap-6 px-6 pt-5 pb-8" data-testid="file-panel">
      <BackButton label={backLabel} onBack={onBack} />

      <header className="flex flex-col gap-2">
        <TypeLine>File · {kindLabel(file.kind)}</TypeLine>
        <h2
          ref={heading}
          tabIndex={-1}
          className="font-display text-2xl leading-tight font-bold break-words text-ink outline-hidden focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus focus-visible:outline-solid"
        >
          {file.name}
        </h2>
        <p className="text-xs text-ink-muted">{meta.join(' · ')}</p>
        {file.hasLock && <LockBadge locked={file.locked} />}
        <p className="sr-only" aria-live="polite" data-testid="lock-announcement">
          {announced.message}
        </p>
      </header>

      {file.missing && (
        <Banner
          tone="danger"
          icon={TriangleAlert}
          title="This file is no longer on disk."
          actions={
            <>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="secondary" size="sm" disabled={readOnly || relinkOptions.length === 0}>
                    Find it…
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="max-w-80">
                  <DropdownMenuLabel>
                    {candidates && candidates.length > 0 ? 'Is it one of these?' : 'Point its links at'}
                  </DropdownMenuLabel>
                  {relinkOptions.map((c) => (
                    <DropdownMenuItem
                      key={c}
                      onSelect={() => useAppStore.getState().relinkFile(file.path, c)}
                    >
                      <span className="truncate">{c}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                variant="destructive"
                size="sm"
                disabled={readOnly}
                onClick={() => {
                  useAppStore.getState().forgetFile(file.path)
                  onBack()
                }}
              >
                Remove
              </Button>
            </>
          }
        >
          It may have been moved or renamed outside the app. Its links stay until you remove it.
        </Banner>
      )}

      <PreviewCard
        file={file}
        deps={previewDeps}
        onUnlock={() => openFileLockDialog(file.path, 'unlock')}
        onRelock={() => relockFile(file.path)}
      />

      <div className="flex flex-wrap gap-2">
        {/* The wrapper is always here (display: contents when idle) so the button keeps its identity in link mode:
            focus returns to this very element when the mode ends (D26). */}
        <div
          className={cn(
            linkingThis
              ? 'flex min-w-0 basis-full items-center gap-1 rounded-md border border-dashed border-blue-300 bg-blue-50 pr-1'
              : 'contents',
          )}
        >
          <Button
            ref={linkButton}
            onClick={(e) => startLink(e.currentTarget)}
            aria-disabled={linkingThis || readOnly || file.missing || undefined}
            className={cn(
              'aria-disabled:pointer-events-auto aria-disabled:cursor-not-allowed',
              linkingThis &&
                'min-w-0 flex-1 shrink justify-start bg-transparent font-normal text-blue-700 shadow-none hover:bg-transparent aria-disabled:cursor-default aria-disabled:opacity-100',
            )}
          >
            <Link2 aria-hidden="true" />
            {linkingThis ? <span className="min-w-0 truncate">{LINKING_WAIT}</span> : LINKING.startButton}
          </Button>
          {linkingThis && (
            <Button
              variant="ghost"
              size="sm"
              className="text-blue-700 hover:bg-blue-100"
              onClick={() => useAppStore.getState().cancelLinking()}
            >
              Cancel
            </Button>
          )}
        </div>
        {openable ? (
          <Button variant="secondary" onClick={() => void open()} loading={opening}>
            <ExternalLink aria-hidden="true" />
            Open
          </Button>
        ) : (
          <WithTooltip
            label={
              file.missing
                ? 'File not found'
                : file.locked
                  ? FILE_LOCK_COPY.openLocked
                  : 'Hidden in Demo mode'
            }
          >
            <Button
              variant="secondary"
              aria-disabled="true"
              className="aria-disabled:pointer-events-auto aria-disabled:cursor-not-allowed"
            >
              <ExternalLink aria-hidden="true" />
              Open
            </Button>
          </WithTooltip>
        )}
        <Button
          variant="secondary"
          aria-pressed={file.starred}
          disabled={readOnly}
          onClick={() => useAppStore.getState().toggleFileStar(file.path)}
        >
          <Star aria-hidden="true" className={cn(file.starred && 'fill-current')} />
          {file.starred ? 'Starred' : 'Star'}
        </Button>
      </div>

      <section aria-labelledby={linkedHeading} className="flex flex-col gap-2">
        <SectionHeading
          id={linkedHeading}
          title="Linked concepts"
          count={linked.length}
          countLabel={plural(linked.length, 'linked concept')}
        />
        {linked.length === 0 ? (
          <p className="text-sm text-ink-muted">{EMPTY.fileConcepts.body}</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {linked.map((l) => (
              <li key={l.conceptId}>
                <Chip
                  tone="concept"
                  onClick={() => selectConcept(l.conceptId)}
                  onRemove={readOnly ? undefined : () => unlink(l.conceptId)}
                  removeLabel={`Unlink file from ${l.concept.name}`}
                >
                  {`${l.concept.name} · ${l.label}`}
                </Chip>
              </li>
            ))}
          </ul>
        )}
      </section>

      <PrivacyToggles
        path={file.path}
        isPrivate={file.private}
        note={file.note}
        demo={demo}
        disabled={readOnly}
        lock={lockState}
      />

      <div className="flex items-start gap-2 text-xs text-ink-muted">
        <FolderOpen className="mt-0.5 size-4 shrink-0 text-mist-600" strokeWidth={1.75} aria-hidden="true" />
        <span className="min-w-0 flex-1 break-all">{file.path}</span>
        <WithTooltip label="Copy path">
          <Button
            variant="ghost"
            size="icon-sm"
            className="-mt-1.5"
            aria-label="Copy path"
            onClick={() => void copyPath()}
          >
            <Copy aria-hidden="true" />
          </Button>
        </WithTooltip>
      </div>

      <PanelNote icon={Link2} className="mt-auto border-t border-line pt-4">
        <p>
          <ProofLine {...PROOF.noCopy} />
        </p>
      </PanelNote>

      <ConceptPicker open={pickerOpen} onOpenChange={setPickerOpen} paths={[file.path]} />
    </div>
  )
}

function BackButton({ label, onBack }: { label: string; onBack(): void }) {
  return (
    <Button variant="ghost" size="sm" className="-ml-2 self-start text-ink-muted" onClick={onBack}>
      <ArrowLeft aria-hidden="true" />
      {label}
    </Button>
  )
}

interface PrivacyTogglesProps {
  path: FilePath
  isPrivate: boolean
  note: boolean
  demo: boolean
  disabled: boolean
  lock: 'none' | 'locked' | 'open'
}

/** Under the title while the file has a password: the state in words, not only an icon. */
function LockBadge({ locked }: { locked: boolean }) {
  const Icon = locked ? LockKeyhole : LockKeyholeOpen
  return (
    <p
      className={cn(
        'inline-flex items-center gap-1.5 self-start rounded-sm px-2 py-0.5 text-xs font-bold',
        locked ? 'bg-blue-100 text-blue-800' : 'bg-mist-100 text-mist-800',
      )}
      data-testid="lock-badge"
    >
      <Icon className="size-3.5" strokeWidth={2} aria-hidden="true" />
      {locked ? FILE_LOCK_COPY.panel.badgeLocked : FILE_LOCK_COPY.panel.badgeOpen}
    </p>
  )
}

/** "Private" hides the file on every screen in Demo mode; "Personal note" blurs its preview there. Turning either off
 *  while Demo mode is on would show something Demo mode is hiding, so that direction waits until Demo mode is off. */
function PrivacyToggles({ path, isPrivate, note, demo, disabled, lock }: PrivacyTogglesProps) {
  const ids = useId()
  const rows = [
    {
      key: 'private' as const,
      label: 'Private',
      hint: 'Hidden on every screen in Demo mode.',
      checked: isPrivate,
      locked: demo && isPrivate,
    },
    {
      key: 'note' as const,
      label: 'Personal note',
      hint: 'Preview blurred in Demo mode.',
      checked: note,
      locked: demo && note,
    },
  ]
  return (
    <section
      aria-label="Privacy"
      className="flex flex-col divide-y divide-line rounded-xl border border-line"
    >
      {rows.map((r) => (
        <div key={r.key} className="flex items-center justify-between gap-4 px-4 py-3">
          <div className="min-w-0">
            <label htmlFor={`${ids}-${r.key}`} className="text-sm font-bold text-ink">
              {r.label}
            </label>
            <p id={`${ids}-${r.key}-hint`} className="text-xs text-ink-muted">
              {r.locked ? 'Leave Demo mode to change this.' : r.hint}
            </p>
          </div>
          <Switch
            id={`${ids}-${r.key}`}
            aria-describedby={`${ids}-${r.key}-hint`}
            checked={r.checked}
            disabled={disabled || r.locked}
            onCheckedChange={(on) => markFiles([path], r.key, on)}
          />
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
        <div className="min-w-0">
          <p id={`${ids}-lock`} className="text-sm font-bold text-ink">
            {FILE_LOCK_COPY.panel.label}
          </p>
          <p id={`${ids}-lock-hint`} className="text-xs text-ink-muted">
            {lock === 'none'
              ? FILE_LOCK_COPY.panel.hintNone
              : lock === 'locked'
                ? FILE_LOCK_COPY.panel.hintLocked
                : FILE_LOCK_COPY.panel.hintOpen}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {lock === 'none' ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={disabled}
              aria-describedby={`${ids}-lock-hint`}
              onClick={() => openFileLockDialog(path, 'lock')}
            >
              <LockKeyhole aria-hidden="true" strokeWidth={1.75} />
              {FILE_LOCK_COPY.panel.lockButton}
            </Button>
          ) : (
            <>
              {lock === 'locked' && (
                <Button variant="secondary" size="sm" onClick={() => openFileLockDialog(path, 'unlock')}>
                  {FILE_LOCK_COPY.panel.unlockButton}
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={() => openFileLockDialog(path, 'remove')}
              >
                {FILE_LOCK_COPY.panel.removeButton}
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
