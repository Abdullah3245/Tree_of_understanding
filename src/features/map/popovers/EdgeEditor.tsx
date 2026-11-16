// src/features/map/popovers/EdgeEditor.tsx — "Edit relationship" (D7), opened from a label pill or openEdgeEditor().
// The sentence reads the edge the way the whole app does: "{to} — {label} — {from}" (the label describes `to`).
import { useId, useState } from 'react'
import { ArrowLeftRight, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Id } from '@/lib/model/types'
import { useAppStore } from '@/lib/store'
import { MAP_TEXT } from '@/features/map/strings'
import { AnchoredPopover } from '@/features/map/popovers/AnchoredPopover'
import { RelationSentence } from '@/features/map/popovers/RelationSentence'
import { RelationPicker } from '@/features/map/popovers/RelationPicker'
import { isValidRelation, labelOf, relationOf, type RelationValue } from '@/features/map/popovers/relation'
import type { Point } from '@/lib/graph/geometry'

export function EdgeEditor({ edgeId, anchor, onClose }: { edgeId: Id; anchor: Point; onClose(): void }) {
  const edge = useAppStore((s) => s.index.edges.find((e) => e.id === edgeId))
  const fromName = useAppStore((s) => s.index.concepts.find((c) => c.id === edge?.from)?.name ?? '')
  const toName = useAppStore((s) => s.index.concepts.find((c) => c.id === edge?.to)?.name ?? '')
  const [value, setValue] = useState<RelationValue>(() => relationOf(edge?.label ?? 'related to'))
  const formId = useId()
  if (!edge) return null
  const label = labelOf(value)
  const valid = isValidRelation(value)
  const save = () => {
    if (!valid) return
    if (label !== edge.label) useAppStore.getState().updateEdge(edge.id, { label })
    onClose()
  }
  return (
    <AnchoredPopover
      anchor={anchor}
      onClose={onClose}
      label={MAP_TEXT.edgeTitle}
      estimatedHeight={470}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            {MAP_TEXT.cancel}
          </Button>
          <Button type="submit" form={formId} disabled={!valid}>
            {MAP_TEXT.save}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-xl text-ink">{MAP_TEXT.edgeTitle}</h2>
          <RelationSentence from={fromName} to={toName} label={label || '…'} />
        </div>
        <RelationPicker value={value} onChange={setValue} onSubmit={save} />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => useAppStore.getState().reverseEdge(edge.id)}
          >
            <ArrowLeftRight aria-hidden="true" />
            {MAP_TEXT.reverse}
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="ml-auto"
            onClick={() => {
              useAppStore.getState().deleteEdge(edge.id)
              onClose()
            }}
          >
            <Trash2 aria-hidden="true" />
            {MAP_TEXT.remove}
          </Button>
        </div>
      </form>
    </AnchoredPopover>
  )
}
