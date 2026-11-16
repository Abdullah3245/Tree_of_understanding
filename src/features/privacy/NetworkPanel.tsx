// src/features/privacy/NetworkPanel.tsx — "nothing but fonts leaves this computer", shown live (R11, plan 50 §4.2).
// Reads the browser's own Resource Timing records and Content-Security-Policy reports through lib/privacy/network.
// It checks every request against the workspace's file names but never displays those names.
import { useEffect, useId, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  buildReport,
  findLeaks,
  getNetworkSnapshot,
  refreshNetworkSources,
  startNetworkMonitor,
  subscribeNetwork,
  type RequestKind,
  type RequestRecord,
} from '@/lib/privacy/network'
import { useAppStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { NETWORK_COPY } from '@/features/privacy/copy'

export interface NetworkPanelProps {
  /** Lab only: a button that tries to reach example.com, to watch the browser refuse it. */
  showProbe?: boolean
  className?: string
}

const LIST_LIMIT = 500
const KIND_TONE: Record<RequestKind, string> = {
  app: 'bg-mist-100 text-mist-800',
  fonts: 'bg-blue-50 text-blue-800',
  local: 'bg-mist-100 text-mist-800',
  other: 'bg-danger-soft text-danger',
}

const truncate = (url: string, max = 80) => (url.length > max ? `${url.slice(0, max - 1)}…` : url)

export function NetworkPanel({ showProbe = false, className }: NetworkPanelProps) {
  const ids = useId()
  useEffect(() => startNetworkMonitor(), []) // idempotent: main.tsx started it first thing
  const snapshot = useSyncExternalStore(subscribeNetwork, getNetworkSnapshot, getNetworkSnapshot)
  const files = useAppStore((s) => s.scan.files)
  const names = useMemo(() => files.map((f) => f.name), [files])
  const report = useMemo(() => buildReport(snapshot.records, names, snapshot.blocked), [snapshot, names])
  const [showAll, setShowAll] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [probe, setProbe] = useState<'idle' | 'refused' | 'sent'>('idle')
  // A request that carried a file name is counted but its address is never printed (that would show the name).
  const leaked = useMemo(() => new Set(report.leaks), [report])
  const address = (r: RequestRecord) => (leaked.has(r) ? NETWORK_COPY.addressHidden : r.url)
  // The same rule for refused attempts: checked as if they had reached another host (the whole address counts).
  const blockedLeaks = useMemo(() => {
    const asRecords = report.blocked.map((b): RequestRecord => ({
      url: b.url,
      host: '',
      kind: 'other',
      initiator: '',
      at: 0,
      bytes: 0,
      source: '',
    }))
    return new Set(findLeaks(asRecords, names).map((r) => r.url))
  }, [report, names])
  const blockedAddress = (url: string) => (blockedLeaks.has(url) ? NETWORK_COPY.addressHidden : url)
  const attention = report.unexpected.length + report.leaks.length + report.blocked.length
  const supported = typeof PerformanceObserver === 'function'

  const refresh = async () => {
    setRefreshing(true)
    try {
      await refreshNetworkSources()
    } finally {
      setRefreshing(false)
    }
  }
  const tryExample = async () => {
    const outcome = await fetch('https://example.com/tou-csp-check', { cache: 'no-store' }).then(
      () => 'sent' as const,
      () => 'refused' as const,
    )
    setProbe(outcome)
  }

  return (
    <div data-network-panel="" className={cn('grid gap-4', className)}>
      <div className="flex flex-wrap items-center gap-3">
        <span
          data-state={report.ok ? 'ok' : 'attention'}
          className={cn(
            'inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-bold',
            report.ok
              ? 'border-success-line bg-success-soft text-success'
              : 'border-danger-line bg-danger-soft text-danger',
          )}
        >
          {report.ok ? (
            <CircleCheck className="size-3.5" strokeWidth={2} aria-hidden="true" />
          ) : (
            <CircleAlert className="size-3.5" strokeWidth={2} aria-hidden="true" />
          )}
          {report.ok ? NETWORK_COPY.ok : NETWORK_COPY.attention(attention)}
        </span>
        <Button
          variant="secondary"
          size="sm"
          className="ml-auto"
          loading={refreshing}
          onClick={() => void refresh()}
        >
          <RefreshCw aria-hidden="true" strokeWidth={1.75} />
          {NETWORK_COPY.refresh}
        </Button>
      </div>

      <p className="text-sm text-ink tabular-nums" aria-live="polite">
        {NETWORK_COPY.summary(report.total, report.counts.app, report.counts.fonts, report.counts.other)}
      </p>

      {import.meta.env.DEV && (
        <p className="flex items-start gap-2 text-xs text-ink-muted">
          <Info className="mt-px size-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          {NETWORK_COPY.devNote}
        </p>
      )}

      {!supported ? (
        <p className="text-sm text-ink-muted">{NETWORK_COPY.empty}</p>
      ) : (
        report.hosts.length > 0 && (
          <div className="overflow-hidden rounded-lg border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{NETWORK_COPY.hostsCaption}</caption>
              <thead className="bg-muted text-xs text-ink-muted">
                <tr>
                  <th scope="col" className="w-1/2 px-4 py-2 font-bold">
                    {NETWORK_COPY.host}
                  </th>
                  <th scope="col" className="px-4 py-2 font-bold">
                    {NETWORK_COPY.kind}
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-bold">
                    {NETWORK_COPY.requests}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {report.hosts.map((row) => (
                  <tr key={`${row.kind} ${row.host}`} data-host-kind={row.kind}>
                    <td
                      className="max-w-0 truncate px-4 py-2.5 font-bold text-ink"
                      title={row.host || NETWORK_COPY.localHost}
                    >
                      {row.host || NETWORK_COPY.localHost}
                    </td>
                    <td className="px-4 py-2.5">
                      <KindBadge kind={row.kind} />
                    </td>
                    <td className="px-4 py-2.5 text-right text-ink tabular-nums">{row.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {report.blocked.length > 0 && (
        <Problem title={NETWORK_COPY.blockedTitle(report.blocked.length)} hint={NETWORK_COPY.blockedHint}>
          {report.blocked.slice(0, 20).map((b, i) => (
            <li key={`${b.url}-${i}`} className="truncate">
              {truncate(blockedAddress(b.url))} <span className="text-ink-muted">({b.directive})</span>
            </li>
          ))}
        </Problem>
      )}
      {report.unexpected.length > 0 && (
        <Problem title={NETWORK_COPY.unexpectedTitle(report.unexpected.length)}>
          {report.unexpected.slice(0, 20).map((r, i) => (
            <li key={`${r.source}-${r.at}-${i}`} className="truncate">
              {truncate(address(r))}
            </li>
          ))}
        </Problem>
      )}
      {report.leaks.length > 0 && (
        // Only the count: listing the URLs would print the very file names this check protects.
        <Problem title={NETWORK_COPY.leaksTitle(report.leaks.length)} />
      )}

      <p className="text-xs text-ink-muted">{NETWORK_COPY.namesChecked(report.namesChecked)}</p>

      {snapshot.records.length > 0 && (
        <div>
          <Button
            variant="link"
            size="sm"
            aria-expanded={showAll}
            aria-controls={`${ids}-list`}
            onClick={() => setShowAll((v) => !v)}
          >
            {showAll ? NETWORK_COPY.hideAll : NETWORK_COPY.showAll}
          </Button>
          {showAll && <RequestList id={`${ids}-list`} records={snapshot.records} address={address} />}
        </div>
      )}

      {showProbe && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" size="sm" onClick={() => void tryExample()}>
            {NETWORK_COPY.probe}
          </Button>
          {probe !== 'idle' && (
            <p role="status" className={cn('text-sm', probe === 'refused' ? 'text-success' : 'text-danger')}>
              {probe === 'refused' ? NETWORK_COPY.probeRefused : NETWORK_COPY.probeSent}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function KindBadge({ kind }: { kind: RequestKind }) {
  return (
    <span className={cn('inline-flex h-6 items-center rounded-sm px-2 text-xs font-bold', KIND_TONE[kind])}>
      {NETWORK_COPY.kindLabel[kind]}
    </span>
  )
}

function Problem({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-danger-line bg-danger-soft px-4 py-3 text-sm" role="alert">
      <p className="flex items-center gap-2 font-bold text-danger">
        <CircleAlert className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        {title}
      </p>
      {hint && <p className="mt-1 text-ink-muted">{hint}</p>}
      {children && <ul className="mt-2 grid gap-1 text-xs text-ink">{children}</ul>}
    </div>
  )
}

function RequestList({
  id,
  records,
  address,
}: {
  id: string
  records: readonly RequestRecord[]
  address(record: RequestRecord): string
}) {
  const shown = records.slice(0, LIST_LIMIT)
  return (
    <div id={id} className="mt-2 max-h-80 scroll-thin overflow-auto rounded-lg border border-line bg-surface">
      <table className="w-full text-left text-xs">
        <caption className="sr-only">{NETWORK_COPY.listCaption(shown.length, records.length)}</caption>
        <thead className="sticky top-0 bg-muted text-ink-muted">
          <tr>
            <th scope="col" className="px-3 py-2 text-right font-bold">
              {NETWORK_COPY.time}
            </th>
            <th scope="col" className="px-3 py-2 font-bold">
              {NETWORK_COPY.kind}
            </th>
            <th scope="col" className="px-3 py-2 font-bold">
              {NETWORK_COPY.initiator}
            </th>
            <th scope="col" className="px-3 py-2 font-bold">
              {NETWORK_COPY.url}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {shown.map((r, i) => (
            <tr key={`${r.source}-${r.at}-${i}`}>
              <td className="px-3 py-1.5 text-right whitespace-nowrap text-ink-muted tabular-nums">
                {r.at} ms
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">{NETWORK_COPY.kindLabel[r.kind]}</td>
              <td className="px-3 py-1.5 whitespace-nowrap text-ink-muted">{r.initiator}</td>
              <td className="max-w-0 truncate px-3 py-1.5 text-ink" title={address(r)}>
                {truncate(address(r))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {records.length > LIST_LIMIT && (
        <p className="border-t border-line px-3 py-2 text-ink-muted">
          {NETWORK_COPY.listCaption(shown.length, records.length)}
        </p>
      )}
    </div>
  )
}
