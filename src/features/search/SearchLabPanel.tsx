// src/features/search/SearchLabPanel.tsx — the search block of the Lab (plan 40 §9, PLAN D16): the R9 queries and the
// R10 suggestions run through the same functions the screens use, plus the index numbers and "Rebuild index". No
// latency or network blocks (plan 80's metrics and plan 50's NetworkPanel own those).
import { useState } from 'react'
import { CheckCircle2, CircleAlert, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { splitPath } from '@/lib/model/paths'
import type { FilePath, Id } from '@/lib/model/types'
import { SEARCH_CASES, SUGGESTION_CASES } from '@/lib/sample/datasets/course'
import { labReindex, labSearch, labSuggest, useSearchStatus } from '@/lib/search'
import { useAppStore } from '@/lib/store'
import { useView } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'

const PASS_RANK = 3

interface SearchRow {
  query: string
  path: FilePath
  rank: number | null // 1-based, null = not found
}
interface SuggestRow {
  path: FilePath
  expected: Id
  got: Id | null
}

export function SearchLabPanel({ className }: { className?: string }) {
  const status = useSearchStatus()
  const view = useView()
  // The sample course and the scale set (course + 500 generated files, D22) both hold the R9/R10 files.
  const sample = useAppStore((s) => s.source.kind === 'sample')
  const [searchRows, setSearchRows] = useState<SearchRow[] | null>(null)
  const [suggestRows, setSuggestRows] = useState<SuggestRow[] | null>(null)
  const [busy, setBusy] = useState<'search' | 'suggest' | 'rebuild' | null>(null)

  const runSearchCases = async () => {
    setBusy('search')
    try {
      const rows: SearchRow[] = []
      for (const c of SEARCH_CASES) {
        const paths = await labSearch(c.query)
        const i = paths.indexOf(c.path)
        rows.push({ query: c.query, path: c.path, rank: i < 0 ? null : i + 1 })
      }
      setSearchRows(rows)
    } finally {
      setBusy(null)
    }
  }
  const runSuggestCases = async () => {
    setBusy('suggest')
    try {
      const rows: SuggestRow[] = []
      for (const c of SUGGESTION_CASES)
        rows.push({ path: c.path, expected: c.conceptId, got: await labSuggest(c.path) })
      setSuggestRows(rows)
    } finally {
      setBusy(null)
    }
  }
  const rebuild = async () => {
    setBusy('rebuild')
    try {
      await labReindex()
    } finally {
      setBusy(null)
    }
  }
  const conceptName = (id: Id | null) => (id ? (view.conceptById.get(id)?.name ?? id) : '—')
  const searchPassed = searchRows?.filter((r) => r.rank !== null && r.rank <= PASS_RANK).length ?? 0
  const suggestPassed = suggestRows?.filter((r) => r.got === r.expected).length ?? 0

  return (
    <section aria-labelledby="lab-search" className={cn('flex flex-col gap-5', className)}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="lab-search" className="font-display text-2xl text-ink">
            Search
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Full-text search and concept suggestions, run on this device.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          loading={busy === 'rebuild'}
          disabled={busy !== null}
          onClick={rebuild}
        >
          <RefreshCw aria-hidden="true" strokeWidth={1.75} />
          Rebuild index
        </Button>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="State" value={status.phase} />
        <Stat label="Files in the index" value={String(status.docs)} />
        <Stat
          label="Text read"
          value={status.total ? `${status.done} of ${status.total}` : '—'}
          note={status.failed ? `${status.failed} could not be read` : undefined}
        />
        <Stat
          label="First index"
          value={
            status.firstIndexMs !== null
              ? `${(status.firstIndexMs / 1000).toFixed(1)} s`
              : status.restored
                ? 'Restored'
                : '—'
          }
        />
      </dl>

      {!sample ? (
        <p className="rounded-md bg-mist-100 px-4 py-3 text-sm text-ink-muted">
          Open the sample workspace to run the search and suggestion checks.
        </p>
      ) : (
        <div className="grid gap-5 desk:grid-cols-2">
          <CaseTable
            title="R9 · Find by what you remember"
            summary={searchRows ? `${searchPassed} of ${searchRows.length} in the top ${PASS_RANK}` : null}
            onRun={runSearchCases}
            running={busy === 'search'}
            disabled={busy !== null}
            head={['Query', 'Expected file', 'Rank']}
            rows={searchRows?.map((r) => ({
              key: r.query,
              pass: r.rank !== null && r.rank <= PASS_RANK,
              cells: [r.query, splitPath(r.path).name, r.rank === null ? 'Not found' : `#${r.rank}`],
            }))}
          />
          <CaseTable
            title="R10 · Suggest a concept"
            summary={suggestRows ? `${suggestPassed} of ${suggestRows.length} correct` : null}
            onRun={runSuggestCases}
            running={busy === 'suggest'}
            disabled={busy !== null}
            head={['File', 'Expected', 'Suggested']}
            rows={suggestRows?.map((r) => ({
              key: r.path,
              pass: r.got === r.expected,
              cells: [splitPath(r.path).name, conceptName(r.expected), conceptName(r.got)],
            }))}
          />
        </div>
      )}
    </section>
  )
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2.5">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-bold text-ink capitalize tabular-nums">{value}</dd>
      {note && <dd className="text-xs text-danger">{note}</dd>}
    </div>
  )
}

function CaseTable({
  title,
  summary,
  onRun,
  running,
  disabled,
  head,
  rows,
}: {
  title: string
  summary: string | null
  onRun(): void
  running: boolean
  disabled: boolean
  head: [string, string, string]
  rows: Array<{ key: string; pass: boolean; cells: [string, string, string] }> | undefined
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-lg border border-line bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-ink">{title}</h3>
          {summary && <p className="text-xs text-ink-muted">{summary}</p>}
        </div>
        <Button size="sm" variant="secondary" loading={running} disabled={disabled} onClick={onRun}>
          Run
        </Button>
      </div>
      {rows ? (
        <table className="w-full table-fixed text-left text-xs">
          <thead className="text-ink-muted">
            <tr>
              {head.map((h) => (
                <th key={h} scope="col" className="px-4 py-2 font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.key}>
                {r.cells.map((c, i) => (
                  <td key={i} className={cn('truncate px-4 py-2 text-ink', i === 0 && 'font-bold')} title={c}>
                    {i === 2 ? (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5',
                          r.pass ? 'text-success' : 'text-danger',
                        )}
                      >
                        {r.pass ? (
                          <CheckCircle2
                            className="size-3.5"
                            strokeWidth={1.75}
                            aria-label="Pass"
                            role="img"
                          />
                        ) : (
                          <CircleAlert className="size-3.5" strokeWidth={1.75} aria-label="Fail" role="img" />
                        )}
                        {c}
                      </span>
                    ) : (
                      c
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="px-4 py-6 text-xs text-ink-muted">Not run yet.</p>
      )}
    </div>
  )
}
