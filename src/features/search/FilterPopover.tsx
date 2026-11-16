import { useId, useMemo, useState, type ReactNode } from 'react'
import { Chip } from '@/components/ui/chip'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { WithTooltip } from '@/components/ui/tooltip'
import { plural } from '@/lib/copy'
import { fold } from '@/lib/search/tokenize'
import {
  clearFilters,
  filterValues,
  KIND_OPTIONS,
  MODIFIED_OPTIONS,
  parseQuery,
  relationOptions,
  setFilter,
} from '@/lib/search'
import { useView } from '@/lib/store/hooks'
import { CONNECTION_OPTIONS, FILTER_LABEL, normalKind, type ConnectionValue } from '@/features/search/labels'

export interface FilterPopoverProps {
  query: string
  onQueryChange(query: string): void
  /** Files the current query returns, for "Show {n} files". */
  resultCount: number
  open?: boolean
  onOpenChange?(open: boolean): void
  /** The trigger (rendered with asChild). */
  children: ReactNode
  align?: 'start' | 'center' | 'end'
  /** Tooltip on the trigger. */
  tooltip?: string
}

const ANY = '__any'
const CUSTOM = '__custom'
const CONNECTION_IS = new Set(['linked', 'unlinked', 'multi'])
const SPAN = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/
const same = (a: string, b: string) => fold(a).trim() === fold(b).trim()

/**
 * "Find your material" (PLAN D15). Every control rewrites the query string through setFilter, so the field, the chips
 * and the URL always agree, and the result count updates while the popover is open.
 */
export function FilterPopover({
  query,
  onQueryChange,
  resultCount,
  open,
  onOpenChange,
  children,
  align = 'end',
  tooltip,
}: FilterPopoverProps) {
  const trigger = <PopoverTrigger asChild>{children}</PopoverTrigger>
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      {tooltip ? <WithTooltip label={tooltip}>{trigger}</WithTooltip> : trigger}
      <PopoverContent
        align={align}
        className="w-[min(380px,calc(100vw-24px))] p-0"
        aria-label="Search filters"
      >
        <FilterForm
          query={query}
          onQueryChange={onQueryChange}
          resultCount={resultCount}
          onDone={() => onOpenChange?.(false)}
        />
      </PopoverContent>
    </Popover>
  )
}

function FilterForm({
  query,
  onQueryChange,
  resultCount,
  onDone,
}: {
  query: string
  onQueryChange(q: string): void
  resultCount: number
  onDone(): void
}) {
  const view = useView()
  const id = useId()
  const parsed = useMemo(() => parseQuery(query), [query])

  const kinds = filterValues(parsed, 'type').map(normalKind)
  const mapValue = filterValues(parsed, 'map')[0]
  const map = mapValue ? view.maps.find((m) => same(m.name, mapValue) || m.id === mapValue) : undefined
  const conceptValue = filterValues(parsed, 'concept')[0]
  const concepts = map ? (view.conceptsByMap.get(map.id) ?? []) : null
  const concept = conceptValue
    ? [...view.conceptById.values()].find((c) => same(c.name, conceptValue) || c.id === conceptValue)
    : undefined
  const isValues = filterValues(parsed, 'is').map((v) => v.toLowerCase())
  const connection: ConnectionValue =
    (CONNECTION_OPTIONS.find((o) => isValues.includes(o.value))?.value as ConnectionValue | undefined) ??
    'any'
  const starred = isValues.includes('starred')
  const modified = filterValues(parsed, 'modified')[0]?.toLowerCase()
  const preset = MODIFIED_OPTIONS.find((o) => o.value === modified)
  const span = modified ? SPAN.exec(modified) : null
  const [customOpen, setCustomOpen] = useState(!!span)
  const modifiedSelect = preset ? preset.value : span || customOpen ? CUSTOM : ANY
  const relValue = filterValues(parsed, 'rel')[0]
  const relations = useMemo(() => relationOptions(view), [view])
  const rel = relValue ? relations.find((r) => same(r, relValue)) : undefined

  const kindOptions = KIND_OPTIONS.filter((o) => o.value !== 'other')
  const toggleKind = (value: string) => {
    const next = kinds.includes(value) ? kinds.filter((k) => k !== value) : [...kinds, value]
    onQueryChange(setFilter(query, 'type', next))
  }
  const setIs = (keep: (v: string) => boolean, add: string[]) => {
    const rest = isValues.filter(keep)
    onQueryChange(setFilter(query, 'is', [...rest, ...add]))
  }
  const [from, setFrom] = useState(span?.[1] ?? '')
  const [to, setTo] = useState(span?.[2] ?? '')
  const applyRange = (a: string, b: string) => {
    if (a && b) onQueryChange(setFilter(query, 'modified', [a <= b ? `${a}..${b}` : `${b}..${a}`]))
  }

  return (
    <div className="flex max-h-[min(640px,80vh)] flex-col">
      <div className="flex items-baseline justify-between gap-3 border-b border-line px-4 pt-4 pb-3">
        <h2 className="font-display text-xl text-ink">Find your material</h2>
        <span className="text-xs text-ink-muted tabular-nums" aria-live="polite">
          {plural(resultCount, 'file')}
        </span>
      </div>

      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-4 py-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-xs font-bold text-ink">{FILTER_LABEL.kind}</legend>
          <div className="flex flex-wrap gap-1.5">
            {kindOptions.map((o) => (
              <Chip
                key={o.value}
                tone="filter"
                selected={kinds.includes(o.value)}
                onClick={() => toggleKind(o.value)}
              >
                {o.label}
              </Chip>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <Field label={FILTER_LABEL.map} id={`${id}-map`}>
            <Select
              value={map ? map.id : ANY}
              onValueChange={(v) => {
                const next = setFilter(query, 'concept', [])
                const m = view.mapById.get(v)
                onQueryChange(setFilter(next, 'map', m ? [m.name] : []))
              }}
            >
              <SelectTrigger id={`${id}-map`} size="sm" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Any map</SelectItem>
                {view.maps.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label={FILTER_LABEL.concept} id={`${id}-concept`}>
            <Select
              value={concept ? concept.id : ANY}
              onValueChange={(v) => {
                const c = view.conceptById.get(v)
                onQueryChange(setFilter(query, 'concept', c ? [c.name] : []))
              }}
            >
              <SelectTrigger id={`${id}-concept`} size="sm" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Any concept</SelectItem>
                {concepts
                  ? concepts.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))
                  : view.maps.map((m) => (
                      <SelectGroup key={m.id}>
                        <SelectLabel>{m.name}</SelectLabel>
                        {(view.conceptsByMap.get(m.id) ?? []).map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label={FILTER_LABEL.connections} id={`${id}-conn`}>
            <Select
              value={connection}
              onValueChange={(v) => setIs((x) => !CONNECTION_IS.has(x), v === 'any' ? [] : [v])}
            >
              <SelectTrigger id={`${id}-conn`} size="sm" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CONNECTION_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label={FILTER_LABEL.relationship} id={`${id}-rel`}>
            <Select
              value={rel ?? ANY}
              onValueChange={(v) => onQueryChange(setFilter(query, 'rel', v === ANY ? [] : [v]))}
            >
              <SelectTrigger id={`${id}-rel`} size="sm" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Any relationship</SelectItem>
                {relations.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <div className="col-span-2">
            <Field label={FILTER_LABEL.modified} id={`${id}-mod`}>
              <Select
                value={modifiedSelect}
                onValueChange={(v) => {
                  if (v === CUSTOM) {
                    setCustomOpen(true)
                    applyRange(from, to)
                    return
                  }
                  setCustomOpen(false)
                  onQueryChange(setFilter(query, 'modified', v === ANY ? [] : [v]))
                }}
              >
                <SelectTrigger id={`${id}-mod`} size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY}>Any time</SelectItem>
                  {MODIFIED_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                  <SelectItem value={CUSTOM}>Custom range…</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            {modifiedSelect === CUSTOM && (
              <div className="mt-2 grid grid-cols-2 gap-3">
                <Field label="From" id={`${id}-from`}>
                  <input
                    id={`${id}-from`}
                    type="date"
                    value={from}
                    max={to || undefined}
                    onChange={(e) => {
                      setFrom(e.target.value)
                      applyRange(e.target.value, to)
                    }}
                    className="h-8 w-full rounded-md border border-input bg-surface px-2 text-sm text-ink"
                  />
                </Field>
                <Field label="To" id={`${id}-to`}>
                  <input
                    id={`${id}-to`}
                    type="date"
                    value={to}
                    min={from || undefined}
                    onChange={(e) => {
                      setTo(e.target.value)
                      applyRange(from, e.target.value)
                    }}
                    className="h-8 w-full rounded-md border border-input bg-surface px-2 text-sm text-ink"
                  />
                </Field>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-md bg-mist-100 px-3 py-2.5">
          <Label htmlFor={`${id}-starred`} className="text-sm font-bold text-ink">
            {FILTER_LABEL.starred}
          </Label>
          <Switch
            id={`${id}-starred`}
            checked={starred}
            onCheckedChange={(on) => setIs((x) => x !== 'starred', on ? ['starred'] : [])}
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-3">
        <Button
          variant="ghost"
          size="sm"
          disabled={parsed.filters.length === 0}
          onClick={() => {
            setCustomOpen(false)
            setFrom('')
            setTo('')
            onQueryChange(clearFilters(query))
          }}
        >
          Reset all
        </Button>
        <Button size="sm" onClick={onDone}>
          Show {plural(resultCount, 'file')}
        </Button>
      </div>
    </div>
  )
}

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs font-bold text-ink">
        {label}
      </Label>
      {children}
    </div>
  )
}
