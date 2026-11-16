// src/features/lab/CheckCard.tsx — one Lab check (plan 80 §7.2, styled per plan 60 §7.3): requirement chip, title,
// status pill, summary, the measured rows and a Run button.
import type { ReactNode } from 'react'
import { Check, CircleCheck, CircleAlert, LoaderCircle, Minus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { CheckDef, CheckResult } from '@/features/lab/checks'
import { STATUS_LABEL } from '@/features/lab/labCopy'
import type { CardStatus } from '@/features/lab/labStore'
import { cn } from '@/lib/utils'

const ROWS_SHOWN = 6

const PILL: Record<CardStatus, string> = {
  idle: 'border-line bg-muted text-ink-muted',
  running: 'border-blue-200 bg-blue-50 text-blue-800',
  pass: 'border-success-line bg-success-soft text-success',
  fail: 'border-danger-line bg-danger-soft text-danger',
  skipped: 'border-mist-400 bg-surface text-ink-muted',
  manual: 'border-mist-400 bg-surface text-ink-muted',
}

export function StatusPill({ status }: { status: CardStatus }) {
  const Icon =
    status === 'pass'
      ? CircleCheck
      : status === 'fail'
        ? CircleAlert
        : status === 'running'
          ? LoaderCircle
          : null
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-bold',
        PILL[status],
      )}
    >
      {Icon && (
        <Icon
          className={cn('size-3.5', status === 'running' && 'animate-spin motion-reduce:animate-none')}
          strokeWidth={2}
          aria-hidden="true"
        />
      )}
      {STATUS_LABEL[status]}
    </span>
  )
}

function RowMark({ ok }: { ok: boolean | undefined }) {
  if (ok === undefined)
    return <Minus className="size-4 text-mist-500" strokeWidth={1.75} aria-label="Not judged" />
  return ok ? (
    <Check className="size-4 text-success" strokeWidth={2} aria-label="Within the requirement" />
  ) : (
    <X className="size-4 text-danger" strokeWidth={2} aria-label="Outside the requirement" />
  )
}

function Rows({ rows }: { rows: CheckResult['rows'] }) {
  const table = (slice: CheckResult['rows'], offset = 0) => (
    <table className="w-full table-fixed border-collapse text-sm">
      <tbody>
        {slice.map((row, i) => (
          <tr key={offset + i} className="border-t border-line first:border-t-0">
            <th scope="row" className="w-1/2 py-1.5 pr-3 text-left align-top font-normal text-ink-muted">
              {row.label}
            </th>
            <td className="py-1.5 pr-3 align-top font-bold break-words tabular-nums">{row.value}</td>
            <td className="w-6 py-1.5 align-top">
              <RowMark ok={row.ok} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
  if (rows.length === 0) return null
  if (rows.length <= ROWS_SHOWN) return table(rows)
  return (
    <div>
      {table(rows.slice(0, ROWS_SHOWN))}
      <details className="group mt-1">
        <summary className="cursor-pointer rounded-sm py-1 text-sm font-bold text-blue-600 hover:text-blue-700">
          {rows.length - ROWS_SHOWN} more rows
        </summary>
        {table(rows.slice(ROWS_SHOWN), ROWS_SHOWN)}
      </details>
    </div>
  )
}

export interface CheckCardProps {
  def: CheckDef
  status: CardStatus
  result: CheckResult | undefined
  busy: boolean // another run is in progress
  onRun(): void
  /** Extra controls next to Run (the R10 card's "Run on this folder"). */
  actions?: ReactNode
  note?: ReactNode
}

export function CheckCard({ def, status, result, busy, onRun, actions, note }: CheckCardProps) {
  const titleId = `lab-check-title-${def.id}`
  return (
    <article
      data-testid={`lab-check-${def.id}`}
      data-status={status}
      aria-labelledby={titleId}
      aria-busy={status === 'running' || undefined}
      className={cn(
        'flex min-h-44 flex-col gap-3 rounded-lg border bg-surface p-5 shadow-xs',
        status === 'fail' ? 'border-danger-line' : 'border-line',
      )}
    >
      <header className="flex items-start gap-3">
        <span className="mt-0.5 inline-flex h-6 shrink-0 items-center rounded-sm bg-navy px-2 text-xs font-bold text-mint tabular-nums">
          {def.requirement}
        </span>
        <h3 id={titleId} className="min-w-0 flex-1 text-base font-bold">
          {def.title}
        </h3>
        <StatusPill status={status} />
      </header>

      <p className={cn('text-sm', result ? 'text-ink' : 'text-ink-muted')} aria-live="polite">
        {status === 'running'
          ? 'Measuring…'
          : (result?.summary ?? 'Not run yet. Run it to measure on this computer.')}
      </p>
      {note}

      {result && status !== 'running' && <Rows rows={result.rows} />}

      <footer className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        <Button
          variant="secondary"
          size="sm"
          onClick={onRun}
          disabled={busy}
          loading={status === 'running'}
          aria-label={`Run ${def.requirement}: ${def.title}`}
        >
          Run
        </Button>
        {actions}
        {result && status !== 'running' && (
          <span className="ml-auto text-xs text-ink-muted tabular-nums">Took {result.ms} ms</span>
        )}
      </footer>
    </article>
  )
}
