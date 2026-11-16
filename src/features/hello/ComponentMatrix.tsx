// Hello styles §4 Components (R2): exactly 6 components × 4 states (D25). Each matrix cell is a specimen: the real
// component rendered in one state and frozen (no pointer events, out of the tab order) so the picture never changes
// under the mouse. Hover is forced with data-force="hover" (the `hover:` variant matches it, plan 60 §2.1). Below the
// matrix: every state of the concept node, and a row of the same components live, to try with mouse and keyboard.
import { useEffect, useState, type ReactNode } from 'react'
import { Link2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import {
  CONCEPT_NODE_STATES,
  ConceptNodeShape,
  NODE_TITLE_FONT,
  type ConceptNodeState,
} from '@/components/ui/concept-node'
import { FileRow } from '@/components/ui/file-row'
import { Switch } from '@/components/ui/switch'
import { fontsReady } from '@/lib/fonts'
import { NODE_TEXT_MAX, nodeWidth } from '@/lib/graph/geometry'
import { cn } from '@/lib/utils'
import {
  MATRIX_COMPONENTS,
  MATRIX_STATES,
  NODE_STATE_LABEL,
  SAMPLE_FILE,
  STATE_LABEL,
  type ComponentId,
  type MatrixState,
} from './specimens'

/** Width of a node titled `title`, measured with the node font once web fonts are ready (falls back in jsdom). */
function useNodeWidth(title: string): number {
  const estimate = () => nodeWidth(Math.min(NODE_TEXT_MAX, title.length * 9))
  const [width, setWidth] = useState(estimate)
  useEffect(() => {
    let live = true
    void fontsReady().then(() => {
      // jsdom has no canvas: keep the estimate there
      if (typeof document === 'undefined' || /jsdom/i.test(navigator.userAgent)) return
      const ctx = document.createElement('canvas').getContext('2d')
      if (!ctx || !live) return
      ctx.font = NODE_TITLE_FONT
      setWidth(nodeWidth(Math.min(NODE_TEXT_MAX, ctx.measureText(title).width)))
    })
    return () => {
      live = false
    }
  }, [title])
  return width
}

/** One concept node drawn in a 200 × 96 SVG centred on the node. */
function NodeSpecimen({
  state,
  width,
  label,
  disabled,
}: {
  state: ConceptNodeState
  width: number
  label: string
  disabled?: boolean
}) {
  return (
    <svg
      viewBox="-100 -48 200 96"
      width={200}
      height={96}
      role="img"
      aria-label={label}
      aria-disabled={disabled || undefined}
      className="block overflow-visible"
    >
      <ConceptNodeShape title="BFS" fileCount={4} width={width} state={state} />
    </svg>
  )
}

/** The component of one matrix cell, rendered in `state`. */
function Specimen({ id, state, nodeW }: { id: ComponentId; state: MatrixState; nodeW: number }) {
  const hover = state === 'hover' ? { 'data-force': 'hover' } : {}
  const selected = state === 'selected'
  const disabled = state === 'disabled'
  switch (id) {
    case 'button-primary':
      return (
        <Button tabIndex={-1} aria-pressed={selected || undefined} disabled={disabled} {...hover}>
          <Link2 strokeWidth={1.75} aria-hidden="true" />
          Create connection
        </Button>
      )
    case 'button-secondary':
      return (
        <Button
          variant="secondary"
          tabIndex={-1}
          aria-pressed={selected || undefined}
          disabled={disabled}
          {...hover}
        >
          <Upload strokeWidth={1.75} aria-hidden="true" />
          Add files
        </Button>
      )
    case 'chip':
      return (
        <Chip
          tone="concept"
          selected={selected}
          disabled={disabled}
          onClick={() => undefined}
          tabIndex={-1}
          {...hover}
        >
          Shortest Paths
        </Chip>
      )
    case 'toggle':
      return disabled ? (
        <span className="flex items-center gap-3">
          <Switch tabIndex={-1} checked={false} disabled aria-label="Demo mode (off, disabled)" />
          <Switch tabIndex={-1} checked disabled aria-label="Demo mode (on, disabled)" />
        </span>
      ) : (
        <Switch
          tabIndex={-1}
          checked={selected}
          aria-label={selected ? 'Demo mode (on)' : 'Demo mode (off)'}
          {...hover}
        />
      )
    case 'file-row':
      return (
        <FileRow
          file={SAMPLE_FILE}
          selected={selected}
          disabled={disabled}
          tabIndex={-1}
          className="w-full [&>svg:last-child]:hidden"
          {...hover}
        />
      )
    case 'concept-node': {
      const nodeState: ConceptNodeState = selected ? 'selected' : disabled ? 'disabled' : state
      return (
        <NodeSpecimen
          state={nodeState}
          width={nodeW}
          label={`Concept node BFS, 4 files, ${STATE_LABEL[state].toLowerCase()}`}
          disabled={disabled}
        />
      )
    }
  }
}

export function ComponentMatrix() {
  const nodeW = useNodeWidth('BFS')
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface shadow-xs">
      {/* One <tbody> per component: its name sits on a row of its own above the four states, so each state column
          gets the full width (a file row reads in full) and the name still labels its cells (scope="rowgroup"). */}
      <table className="w-full table-fixed border-collapse text-left" data-testid="component-matrix">
        <caption className="sr-only">
          Six core components in their default, hover, selected and disabled states
        </caption>
        <thead className="bg-muted">
          <tr>
            {MATRIX_STATES.map((state) => (
              <th key={state} scope="col" className="h-10 px-5 text-xs font-bold text-ink-muted">
                {STATE_LABEL[state]}
              </th>
            ))}
          </tr>
        </thead>
        {MATRIX_COMPONENTS.map((component) => (
          <tbody key={component.id} className="border-t border-line" data-component-row={component.id}>
            <tr>
              <th scope="rowgroup" colSpan={MATRIX_STATES.length} className="px-5 pt-4 text-sm font-bold">
                {component.label}
              </th>
            </tr>
            <tr>
              {MATRIX_STATES.map((state) => (
                <td
                  key={state}
                  data-component={component.id}
                  data-state={state}
                  // the file row brings its own 8 px inset: a narrower cell padding lets the full name show
                  className={cn('pt-2 pb-4 align-middle', component.id === 'file-row' ? 'px-3' : 'px-5')}
                >
                  <div className="pointer-events-none flex min-h-14 items-center">
                    <Specimen id={component.id} state={state} nodeW={nodeW} />
                  </div>
                </td>
              ))}
            </tr>
          </tbody>
        ))}
      </table>
    </div>
  )
}

/** Every visual state of the concept node, labelled (the matrix shows four of them). */
export function NodeStateStrip() {
  const nodeW = useNodeWidth('BFS')
  return (
    <ul
      className="grid grid-cols-[repeat(auto-fill,minmax(216px,1fr))] gap-4"
      aria-label="Every state of the concept node"
    >
      {CONCEPT_NODE_STATES.map((state) => (
        <li
          key={state}
          data-node-state={state}
          className="flex flex-col items-center gap-2 rounded-lg border border-line bg-canvas px-2 pt-2 pb-3"
        >
          <NodeSpecimen state={state} width={nodeW} label={`Concept node, ${NODE_STATE_LABEL[state]}`} />
          <span className="text-xs font-bold text-ink-muted">{NODE_STATE_LABEL[state]}</span>
        </li>
      ))}
    </ul>
  )
}

function LiveItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-bold text-ink-muted">{label}</span>
      <div className="flex min-h-14 items-center">{children}</div>
    </div>
  )
}

/** A concept node you can hover, focus and select, as on the map. */
function LiveNode() {
  const nodeW = useNodeWidth('BFS')
  const [selected, setSelected] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const state: ConceptNodeState = selected ? 'selected' : focused ? 'focus' : hovered ? 'hover' : 'default'
  return (
    <svg
      viewBox="-110 -48 220 96"
      width={220}
      height={96}
      className="block overflow-visible outline-none"
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label="Focus BFS"
      onClick={() => setSelected((v) => !v)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          setSelected((v) => !v)
        }
      }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={(e) => setFocused(e.currentTarget.matches(':focus-visible'))}
      onBlur={() => setFocused(false)}
    >
      <ConceptNodeShape title="BFS" fileCount={4} width={nodeW} state={state} />
    </svg>
  )
}

export function LiveComponents() {
  const [pressed, setPressed] = useState(false)
  const [chip, setChip] = useState(false)
  const [demo, setDemo] = useState(false)
  const [row, setRow] = useState(false)
  return (
    <div
      className="flex flex-wrap items-start gap-x-10 gap-y-6 rounded-lg border border-line bg-surface p-6 shadow-xs"
      data-testid="live-components"
    >
      <LiveItem label="Primary button">
        <Button aria-pressed={pressed} onClick={() => setPressed((v) => !v)}>
          <Link2 strokeWidth={1.75} aria-hidden="true" />
          Create connection
        </Button>
      </LiveItem>
      <LiveItem label="Secondary button">
        <Button variant="secondary">
          <Upload strokeWidth={1.75} aria-hidden="true" />
          Add files
        </Button>
      </LiveItem>
      <LiveItem label="Chip">
        <Chip tone="concept" selected={chip} onClick={() => setChip((v) => !v)}>
          Shortest Paths
        </Chip>
      </LiveItem>
      <LiveItem label="Toggle">
        <label className="flex items-center gap-3 text-sm">
          <Switch checked={demo} onCheckedChange={setDemo} />
          Demo mode
        </label>
      </LiveItem>
      {/* the larger specimens start a row of their own */}
      <div className="basis-full" aria-hidden="true" />
      <div className="w-80 max-w-full">
        <LiveItem label="File row">
          <FileRow file={SAMPLE_FILE} selected={row} onClick={() => setRow((v) => !v)} />
        </LiveItem>
      </div>
      <div className="max-w-full">
        <LiveItem label="Concept node">
          <LiveNode />
        </LiveItem>
      </div>
    </div>
  )
}
