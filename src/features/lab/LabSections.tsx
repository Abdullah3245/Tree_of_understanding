// src/features/lab/LabSections.tsx — the Lab's lower sections (plan 80 §7.2 items 3–5): Timers, Frame rate and
// Manual steps, plus the small "This build" strip (R1 / R2 facts at a glance).
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Gauge } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { MANUAL_STEPS, METRIC_HOW } from '@/features/lab/labCopy'
import { useLabStore } from '@/features/lab/labStore'
import { useFontStatus } from '@/lib/fonts'
import {
  FPS_BUDGET,
  METRICS,
  METRIC_NAMES,
  getMetricsSnapshot,
  measureFps,
  subscribeMetrics,
} from '@/lib/perf'
import { isFpsBadgeEnabled, setFpsBadgeEnabled } from '@/lib/perf/overlay'
import { cn } from '@/lib/utils'

const fmt = (ms: number) => `${ms < 10 ? ms.toFixed(1) : Math.round(ms).toLocaleString('en')} ms`

export function LabSection({
  id,
  title,
  lede,
  actions,
  children,
}: {
  id: string
  title: string
  lede?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex max-w-[68ch] flex-col gap-1">
          <h2 id={`${id}-title`} className="font-display text-2xl">
            {title}
          </h2>
          {lede && <p className="text-sm text-ink-muted">{lede}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="truncate text-sm font-bold tabular-nums">{children}</dd>
    </div>
  )
}

export function BuildFacts({ reactVersion }: { reactVersion: string }) {
  const fonts = useFontStatus()
  const faces = [fonts.fjalla, fonts.cantarell400, fonts.cantarell700].filter(Boolean).length
  const mode = import.meta.env.MODE === 'production' ? 'Production build' : 'Dev server'
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 rounded-lg border border-line bg-muted px-5 py-3">
      <dl className="flex flex-wrap gap-x-8 gap-y-2" aria-label="This build">
        <Fact label="React">{reactVersion}</Fact>
        <Fact label="Mode">{mode}</Fact>
        <Fact label="Window">
          {window.innerWidth} × {window.innerHeight}
        </Fact>
        <Fact label="Web fonts">{fonts.ready ? `${faces} of 3 loaded` : 'Checking…'}</Fact>
      </dl>
      <nav aria-label="Requirement screens" className="flex items-center gap-4">
        <Link to="/hello" className="text-sm font-bold text-blue-600 hover:text-blue-700 hover:underline">
          Hello world
        </Link>
        <Link to="/styles" className="text-sm font-bold text-blue-600 hover:text-blue-700 hover:underline">
          Hello styles
        </Link>
      </nav>
    </div>
  )
}

export function TimersTable() {
  const snapshot = useSyncExternalStore(subscribeMetrics, getMetricsSnapshot, getMetricsSnapshot)
  const head = 'h-10 px-4 text-left text-xs font-bold whitespace-nowrap text-ink-muted'
  const cell = 'px-4 py-2.5 whitespace-nowrap tabular-nums'
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface shadow-xs">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Timers measured in this browser since the page loaded</caption>
        <thead className="bg-muted">
          <tr>
            <th scope="col" className={head}>
              Timer
            </th>
            <th scope="col" className={head}>
              Req.
            </th>
            <th scope="col" className={cn(head, 'text-right')}>
              Budget
            </th>
            <th scope="col" className={cn(head, 'text-right')}>
              Last
            </th>
            <th scope="col" className={cn(head, 'text-right')}>
              Median
            </th>
            <th scope="col" className={cn(head, 'text-right')}>
              p95
            </th>
            <th scope="col" className={cn(head, 'text-right')}>
              Max
            </th>
            <th scope="col" className={cn(head, 'text-right')}>
              Samples
            </th>
            <th scope="col" className={head}>
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          {METRIC_NAMES.map((name) => {
            const meta = METRICS[name]
            const stats = snapshot[name]
            return (
              <tr
                key={name}
                data-testid={`lab-metric-${name}`}
                data-ms={stats?.last}
                className="border-t border-line"
              >
                <th scope="row" className="px-4 py-2.5 text-left font-normal">
                  {meta.label}
                </th>
                <td className={cn(cell, 'text-ink-muted')}>{meta.requirement}</td>
                <td className={cn(cell, 'text-right text-ink-muted')}>&lt; {fmt(meta.budgetMs)}</td>
                {stats ? (
                  <>
                    <td className={cn(cell, 'text-right font-bold')}>{fmt(stats.last)}</td>
                    <td className={cn(cell, 'text-right')}>{fmt(stats.median)}</td>
                    <td className={cn(cell, 'text-right')}>{fmt(stats.p95)}</td>
                    <td className={cn(cell, 'text-right')}>{fmt(stats.max)}</td>
                    <td className={cn(cell, 'text-right')}>{stats.count}</td>
                    <td className={cell}>
                      <span className={cn('font-bold', stats.ok ? 'text-success' : 'text-danger')}>
                        {stats.ok ? 'In budget' : 'Over budget'}
                      </span>
                    </td>
                  </>
                ) : (
                  <td colSpan={6} className="px-4 py-2.5 text-ink-muted">
                    Not measured yet — {METRIC_HOW[name]}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function FrameRatePanel() {
  const [badge, setBadge] = useState(isFpsBadgeEnabled)
  const [measuring, setMeasuring] = useState(false)
  const fps = useLabStore((s) => s.fps)
  const setFps = useLabStore((s) => s.setFps)

  const measure = async () => {
    setMeasuring(true)
    try {
      setFps(await measureFps(5000))
    } finally {
      setMeasuring(false)
    }
  }

  const link = 'text-sm font-bold text-blue-600 hover:text-blue-700 hover:underline'
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,22rem)] gap-5 rounded-lg border border-line bg-surface p-5 shadow-xs">
      <div className="flex flex-col gap-4">
        <label className="flex items-center gap-3 text-sm font-bold">
          <Switch
            checked={badge}
            onCheckedChange={(on) => {
              setFpsBadgeEnabled(on)
              setBadge(on)
            }}
          />
          Show FPS badge
        </label>
        <p className="max-w-[64ch] text-sm text-ink-muted">
          Pan and zoom with the badge on; it must stay at {FPS_BUDGET} fps or above. For the official
          measurement use the Chrome Performance panel (docs/evidence.md, step 5).
        </p>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Link to="/map/m_fifty?perf=1" className={link}>
            Open Fifty concepts map
          </Link>
          <Link to="/map/m_scale?perf=1" className={link}>
            Open scale map
          </Link>
        </div>
      </div>
      <div className="flex flex-col gap-3 rounded-md bg-muted p-4" aria-live="polite">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-sm font-bold">
            <Gauge className="size-4 text-mist-700" strokeWidth={1.75} aria-hidden="true" />
            This page, 5 seconds
          </span>
          <Button variant="secondary" size="sm" onClick={() => void measure()} loading={measuring}>
            Measure 5 s
          </Button>
        </div>
        {fps ? (
          <p className="flex items-baseline gap-2" data-testid="lab-fps">
            <span
              className={cn(
                'text-3xl font-bold tabular-nums',
                fps.fps >= FPS_BUDGET ? 'text-ink' : 'text-danger',
              )}
            >
              {fps.fps}
            </span>
            <span className="text-sm text-ink-muted">
              fps · worst frame {fps.worstFrameMs} ms · {fps.slowFrames} slow of {fps.frames}
            </span>
          </p>
        ) : (
          <p className="text-sm text-ink-muted">
            {measuring ? 'Counting frames…' : 'No measurement yet. Idle pages run at the screen rate.'}
          </p>
        )}
      </div>
    </div>
  )
}

export function ManualSteps() {
  return (
    <ol className="grid grid-cols-2 gap-x-5 gap-y-3">
      {MANUAL_STEPS.map((step, i) => (
        <li
          key={step.id}
          data-manual-step={step.id}
          className="flex gap-4 rounded-lg border border-line bg-surface p-4"
        >
          <span
            aria-hidden="true"
            className="flex size-7 shrink-0 items-center justify-center rounded-full border border-mist-400 text-xs font-bold tabular-nums"
          >
            {i + 1}
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-sm font-bold">
              {step.title} <span className="font-normal text-ink-muted">({step.requirement})</span>
            </p>
            <p className="text-sm text-ink-muted">{step.how}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}
