// src/features/lab/LabPage.tsx — /lab (lazy, inside the shell). Live evidence for R1–R12 on this computer (plan 80
// §7.2, cards per plan 60 §7.3, D4 one data-set button, D21 "Run on this folder").
import { useEffect, useState, version as reactVersion } from 'react'
import { Download, FolderOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { labAdapters } from '@/features/lab/adapters'
import { CheckCard } from '@/features/lab/CheckCard'
import {
  CHECKS,
  R10_EXPECTED_FILE,
  buildReport,
  runCheck,
  suggestOnFolder,
  type CheckContext,
  type CheckDef,
  type CheckResult,
} from '@/features/lab/checks'
import { useLabStore, statusOf } from '@/features/lab/labStore'
import { BuildFacts, FrameRatePanel, LabSection, ManualSteps, TimersTable } from '@/features/lab/LabSections'
import { workspace } from '@/lib/persist'
import { useAppStore } from '@/lib/store'
import { cn } from '@/lib/utils'

const context = (): CheckContext => ({ store: useAppStore, workspace, adapters: labAdapters })

const CONNECTION_LABEL = {
  connected: 'Connected',
  'needs-permission': 'Needs permission',
  denied: 'Access denied',
  missing: 'Folder missing',
} as const

type Busy = 'scale' | 'sample' | 'folder' | null

function WorkspaceCard() {
  const source = useAppStore((s) => s.source)
  const files = useAppStore((s) => s.scan.files.length)
  const concepts = useAppStore((s) => s.index.concepts.length)
  const maps = useAppStore((s) => s.index.maps.length)
  const connection = useAppStore((s) => s.connection)
  const readOnly = useAppStore((s) => s.readOnly)
  const [busy, setBusy] = useState<Busy>(null)
  const [message, setMessage] = useState<string | null>(null)

  const kind =
    source.kind === 'folder'
      ? 'Folder on this computer'
      : source.id === 'scale'
        ? 'Scale test data set'
        : 'Sample workspace'

  const openSample = async (which: 'sample' | 'scale') => {
    setBusy(which)
    setMessage(which === 'scale' ? 'Loading the scale data set…' : 'Opening the sample workspace…')
    try {
      await workspace.openSample(which)
      setMessage(null)
    } catch (error) {
      setMessage(`Couldn't open it: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setBusy(null)
    }
  }
  // the picker must open inside the click handler (user activation), so no await before openFolder()
  const openFolder = () => {
    setBusy('folder')
    setMessage(null)
    workspace
      .openFolder()
      .then((outcome) => {
        if (outcome === 'unsupported')
          setMessage('This browser cannot open folders. Use desktop Chrome or Edge.')
      })
      .catch((error: unknown) =>
        setMessage(`Couldn't open the folder: ${error instanceof Error ? error.message : String(error)}`),
      )
      .finally(() => setBusy(null))
  }

  return (
    <section
      aria-labelledby="lab-workspace-title"
      data-testid="lab-workspace"
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-8 gap-y-4 rounded-lg border border-line bg-surface p-5 shadow-xs"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-xs text-ink-muted">{kind}</p>
        <h2 id="lab-workspace-title" className="truncate text-xl font-bold">
          {source.name}
        </h2>
        <p className="text-sm tabular-nums">
          <span className="font-bold">{files.toLocaleString('en')} files</span>
          <span className="text-ink-muted">
            {' '}
            · {concepts} concepts · {maps} maps · {CONNECTION_LABEL[connection]}
            {readOnly && ' · Read-only in this tab'}
          </span>
        </p>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          onClick={() => void openSample('scale')}
          disabled={readOnly || busy !== null}
          loading={busy === 'scale'}
        >
          Load scale data set
        </Button>
        <Button
          variant="secondary"
          onClick={() => void openSample('sample')}
          disabled={readOnly || busy !== null}
          loading={busy === 'sample'}
        >
          Back to sample workspace
        </Button>
        <Button variant="secondary" onClick={openFolder} disabled={busy !== null} loading={busy === 'folder'}>
          <FolderOpen strokeWidth={1.75} aria-hidden="true" />
          Open folder…
        </Button>
      </div>
      <p role="status" className={cn('col-span-2 text-sm text-ink-muted', !message && 'sr-only')}>
        {message ?? ''}
      </p>
    </section>
  )
}

function download(results: CheckResult[]) {
  const report = buildReport(results, { store: useAppStore })
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `lab-report-${report.generatedAt.replace(/[:.]/g, '-')}.json`
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Checks() {
  const results = useLabStore((s) => s.results)
  const running = useLabStore((s) => s.running)
  const runningAll = useLabStore((s) => s.runningAll)
  const isFolder = useAppStore((s) => s.source.kind === 'folder')
  const busy = runningAll || Object.keys(running).length > 0

  const runOne = async (def: CheckDef) => {
    const lab = useLabStore.getState()
    lab.setRunning(def.id, true)
    try {
      lab.setResult(await runCheck(def, context()))
    } finally {
      useLabStore.getState().setRunning(def.id, false)
    }
  }
  const runAll = async () => {
    useLabStore.getState().setRunningAll(true)
    try {
      for (const def of CHECKS) await runOne(def)
    } finally {
      useLabStore.getState().setRunningAll(false)
    }
  }

  const list = CHECKS.map((def) => results[def.id]).filter((r): r is CheckResult => !!r)
  const tally = { pass: 0, fail: 0, skipped: 0, manual: 0 }
  for (const r of list) tally[r.status]++

  return (
    <LabSection
      id="lab-checks"
      title="Checks"
      lede="Each check runs the same code the screens run, on the workspace above. Nothing leaves this computer."
      actions={
        <>
          <Button onClick={() => void runAll()} disabled={busy} loading={runningAll}>
            Run all checks
          </Button>
          <Button variant="secondary" onClick={() => download(list)} disabled={list.length === 0 || busy}>
            <Download strokeWidth={1.75} aria-hidden="true" />
            Download report
          </Button>
        </>
      }
    >
      <p className="text-sm tabular-nums" role="status" data-testid="lab-tally">
        {list.length === 0 ? (
          <span className="text-ink-muted">No checks run yet.</span>
        ) : (
          <>
            <span className="font-bold">
              {list.length} of {CHECKS.length} run
            </span>
            <span className="text-ink-muted">
              {' '}
              · {tally.pass} pass · {tally.fail} fail · {tally.skipped} skipped
              {tally.manual > 0 && ` · ${tally.manual} manual`}
            </span>
          </>
        )}
      </p>
      <div className="grid grid-cols-2 gap-5">
        {CHECKS.map((def) => {
          const status = statusOf(def.id, { results, running })
          const r10 = def.id === 'r10-suggest'
          return (
            <CheckCard
              key={def.id}
              def={def}
              status={status}
              result={results[def.id]}
              busy={busy}
              onRun={() => void runOne(def)}
              actions={
                r10 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void runOne(suggestOnFolder)}
                    disabled={busy || !isFolder}
                  >
                    Run on this folder
                  </Button>
                ) : undefined
              }
              note={
                r10 ? (
                  <p className="text-xs text-ink-muted">
                    {isFolder
                      ? `"Run on this folder" reads ${R10_EXPECTED_FILE} from the folder's top level.`
                      : `Open your own folder with ${R10_EXPECTED_FILE} in it to run this on real files.`}
                  </p>
                ) : undefined
              }
            />
          )
        })}
      </div>
    </LabSection>
  )
}

export function LabPage() {
  useEffect(() => {
    const previous = document.title
    document.title = 'Requirement lab · Tree of Understanding'
    return () => {
      document.title = previous
    }
  }, [])

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-12 px-8 pt-8 pb-16">
      <header className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-4xl">Requirement lab</h1>
          <p className="max-w-[64ch] text-base text-ink-muted">Live evidence for R1–R12 on this computer</p>
        </div>
        <BuildFacts reactVersion={reactVersion} />
      </header>

      <WorkspaceCard />
      <Checks />

      <LabSection
        id="lab-timers"
        title="Timers"
        lede="Every timed requirement, as measured in this browser since the page loaded."
      >
        <TimersTable />
      </LabSection>

      <LabSection id="lab-fps" title="Frame rate">
        <FrameRatePanel />
      </LabSection>

      <LabSection
        id="lab-manual"
        title="Manual steps"
        lede="What a script cannot prove for you. docs/evidence.md has the full steps and where to save each screenshot."
      >
        <ManualSteps />
      </LabSection>
    </div>
  )
}
