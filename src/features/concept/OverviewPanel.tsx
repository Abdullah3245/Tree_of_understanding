// src/features/concept/OverviewPanel.tsx — the side panel when nothing is selected (plan 10 §4.6): what this map is,
// how big it is, where to start, and the few gestures that make room on a crowded map.
import { createElement, useId, useMemo, useState } from 'react'
import { Focus, Link2, MousePointer2, Move, Plus, ShieldCheck, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { iconByName } from '@/components/ui/icons'
import { Switch } from '@/components/ui/switch'
import { workspace } from '@/lib/persist'
import type { Id } from '@/lib/model/types'
import { useAppStore } from '@/lib/store'
import { useMapStats, useMapUnits, useView } from '@/lib/store/hooks'
import { usePanelNav } from './nav'
import { addConceptOnMap } from './panelActions'
import { PanelNote, SectionHeading } from './parts'
import { pickFiles } from './pickFiles'

export interface OverviewPanelProps {
  mapId: Id
}

// Plan 10 §4.6 copy, verbatim.
const TIPS = [
  { icon: Move, title: 'Arrange your thinking', body: 'Drag concepts to make the map yours.' },
  { icon: Link2, title: 'One file, many connections', body: 'Drop a file onto any concept to link it.' },
  {
    icon: Focus,
    title: 'Keep the important things close',
    body: 'Select a concept to fade unrelated ideas.',
  },
] as const

export function OverviewPanel({ mapId }: OverviewPanelProps) {
  const view = useView()
  const stats = useMapStats(mapId)
  const units = useMapUnits(mapId)
  const readOnly = useAppStore((s) => s.readOnly)
  const { selectConcept } = usePanelNav()
  const [adding, setAdding] = useState(false)
  const switchId = useId()
  const switchHint = useId()

  const map = view.mapById.get(mapId)

  // Where to start (plan 10 §4.6): BFS when the map has it (the starter Algorithms map, the first step of the guided
  // study session), otherwise the concept with the most files.
  const starter = useMemo(() => {
    const concepts = view.conceptsByMap.get(mapId) ?? []
    const bfs = concepts.find((c) => c.name.trim().toLowerCase() === 'bfs')
    if (bfs) return { id: bfs.id, name: bfs.name }
    let best: { id: Id; name: string; files: number } | null = null
    for (const c of concepts) {
      const files = view.fileCountByConcept.get(c.id) ?? 0
      if (!best || files > best.files) best = { id: c.id, name: c.name, files }
    }
    return best
  }, [view, mapId])

  const simplified = units.length > 0 && units.every((u) => u.collapsed)

  const addFiles = () => {
    const picking = pickFiles() // synchronous inside the click: the browser needs the gesture
    void picking.then(async (files) => {
      if (!files.length) return
      setAdding(true)
      try {
        await workspace.importFiles(files, { toast: true })
      } catch {
        useAppStore.getState().pushToast({ kind: 'error', message: "Couldn't add those files. Try again." })
      } finally {
        setAdding(false)
      }
    })
  }

  if (!map) return null

  return (
    <div className="flex flex-col gap-7 px-6 pt-6 pb-8" data-testid="overview-panel">
      <header className="flex flex-col gap-3">
        <span className="flex size-11 items-center justify-center rounded-xl bg-mist-100 text-mist-700">
          {createElement(iconByName(map.icon), {
            className: 'size-5',
            strokeWidth: 1.75,
            'aria-hidden': true,
          })}
        </span>
        <h2 className="font-display text-3xl leading-tight font-bold text-balance text-ink">{map.name}</h2>
        <p className="max-w-[48ch] text-sm text-ink-muted">
          {map.description.trim() || 'A place for every connection.'}
        </p>
        <p className="text-sm text-ink-muted tabular-nums">
          <strong className="font-bold text-ink">{stats.concepts}</strong>{' '}
          {stats.concepts === 1 ? 'concept' : 'concepts'}
          {' · '}
          <strong className="font-bold text-ink">{stats.files}</strong> {stats.files === 1 ? 'file' : 'files'}
        </p>
      </header>

      {starter && (
        <section aria-labelledby={`${switchId}-start`} className="rounded-lg bg-muted p-4">
          <div className="flex items-start gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-blue-100 text-blue-700">
              <MousePointer2 className="size-4" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 id={`${switchId}-start`} className="text-sm font-bold text-ink">
                Start with a concept
              </h3>
              <p className="mt-0.5 text-xs text-ink-muted">
                Select a node to explore its files and see how the ideas connect.
              </p>
              <Button variant="link" className="mt-2 text-sm" onClick={() => selectConcept(starter.id)}>
                Explore {starter.name}
              </Button>
            </div>
          </div>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => addConceptOnMap(mapId)} disabled={readOnly}>
          <Plus aria-hidden="true" />
          Add concept
        </Button>
        <Button variant="ghost" onClick={addFiles} loading={adding} disabled={readOnly}>
          <Upload aria-hidden="true" />
          Add files
        </Button>
      </div>

      <section aria-labelledby={`${switchId}-tips`} className="flex flex-col gap-3">
        <SectionHeading id={`${switchId}-tips`} title="Make room for understanding" />
        <ul className="flex flex-col gap-3">
          {TIPS.map(({ icon: Icon, title, body }) => (
            <li key={title} className="flex items-start gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-mist-100 text-mist-700">
                <Icon className="size-4" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span className="min-w-0 pt-0.5">
                <span className="block text-sm font-bold text-ink">{title}</span>
                <span className="block text-xs text-ink-muted">{body}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {units.length > 0 && (
        <section className="flex items-start justify-between gap-4 rounded-xl border border-line p-4">
          <div className="min-w-0">
            <label htmlFor={switchId} className="text-sm font-bold text-ink">
              Simplify your map
            </label>
            <p id={switchHint} className="mt-0.5 text-xs text-ink-muted">
              {simplified
                ? 'Related branches are grouped. Open a group to explore its concepts.'
                : 'Group related branches when your collection starts to grow.'}
            </p>
          </div>
          <Switch
            id={switchId}
            aria-label="Cluster concepts"
            aria-describedby={switchHint}
            checked={simplified}
            disabled={readOnly}
            onCheckedChange={(on) => useAppStore.getState().setAllUnitsCollapsed(mapId, on)}
          />
        </section>
      )}

      <PanelNote icon={ShieldCheck} title="Your knowledge. Your space." className="mt-auto" />
    </div>
  )
}
