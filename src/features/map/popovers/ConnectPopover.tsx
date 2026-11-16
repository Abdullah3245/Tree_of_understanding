// src/features/map/popovers/ConnectPopover.tsx — names a new connection between two concepts (drag from a node's knob,
// or Connect mode). Default "related to"; "Swap direction" flips which concept the label describes.
import { useId, useState } from 'react'
import { ArrowLeftRight, GitBranch } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DEFAULT_RELATION, type Id } from '@/lib/model/types'
import type { Point } from '@/lib/graph/geometry'
import { useAppStore } from '@/lib/store'
import { MAP_TEXT } from '@/features/map/strings'
import { AnchoredPopover } from '@/features/map/popovers/AnchoredPopover'
import { RelationSentence } from '@/features/map/popovers/RelationSentence'
import { RelationPicker } from '@/features/map/popovers/RelationPicker'
import { isValidRelation, labelOf, type RelationValue } from '@/features/map/popovers/relation'

export function ConnectPopover({
  from,
  to,
  anchor,
  onClose,
  onCreated,
}: {
  from: Id
  to: Id
  anchor: Point
  onClose(): void
  onCreated?(edgeId: Id): void
}) {
  const [dir, setDir] = useState({ from, to })
  const [value, setValue] = useState<RelationValue>({ choice: DEFAULT_RELATION, custom: '' })
  const fromName = useAppStore((s) => s.index.concepts.find((c) => c.id === dir.from)?.name ?? '')
  const toName = useAppStore((s) => s.index.concepts.find((c) => c.id === dir.to)?.name ?? '')
  const label = labelOf(value)
  const formId = useId()
  const valid = isValidRelation(value)
  const create = () => {
    if (!valid) return
    const id = useAppStore.getState().createEdge({ from: dir.from, to: dir.to, label })
    onClose()
    if (id) onCreated?.(id)
  }
  return (
    <AnchoredPopover
      anchor={anchor}
      onClose={onClose}
      label={MAP_TEXT.connectTitle}
      estimatedHeight={440}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            {MAP_TEXT.cancel}
          </Button>
          <Button type="submit" form={formId} disabled={!valid}>
            <GitBranch aria-hidden="true" />
            {MAP_TEXT.createConnection}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          create()
        }}
      >
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-xl text-ink">{MAP_TEXT.connectTitle}</h2>
          <RelationSentence from={fromName} to={toName} label={label || '…'} />
        </div>
        <RelationPicker value={value} onChange={setValue} onSubmit={create} />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => setDir((d) => ({ from: d.to, to: d.from }))}
        >
          <ArrowLeftRight aria-hidden="true" />
          {MAP_TEXT.swap}
        </Button>
      </form>
    </AnchoredPopover>
  )
}
