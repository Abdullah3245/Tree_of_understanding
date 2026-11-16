import { beforeEach, describe, expect, it } from 'vitest'
import { hydrateCourse } from '@/features/folders/test-utils'
import { layoutThumbnail, THUMB_H, THUMB_W, type ThumbLayout } from '@/features/home/thumbnailLayout'
import type { Concept, ConceptEdge, Unit } from '@/lib/model/types'
import { selectView, useAppStore } from '@/lib/store'

const inside = ({ boxes, bubbles }: ThumbLayout) => {
  for (const b of boxes) {
    expect(b.x - b.w / 2).toBeGreaterThanOrEqual(0)
    expect(b.x + b.w / 2).toBeLessThanOrEqual(THUMB_W)
    expect(b.y - b.h / 2).toBeGreaterThanOrEqual(0)
    expect(b.y + b.h / 2).toBeLessThanOrEqual(THUMB_H)
  }
  for (const c of bubbles) {
    expect(c.x - c.r).toBeGreaterThanOrEqual(0)
    expect(c.x + c.r).toBeLessThanOrEqual(THUMB_W)
  }
}

describe('layoutThumbnail', () => {
  beforeEach(async () => {
    await hydrateCourse(useAppStore)
  })

  it('draws every concept and edge of each sample map inside the card, roots marked', () => {
    const view = selectView(useAppStore.getState())
    for (const map of view.maps) {
      const concepts = view.conceptsByMap.get(map.id) ?? []
      const edges = view.edgesByMap.get(map.id) ?? []
      const hierarchy = view.hierarchyByMap.get(map.id)
      const out = layoutThumbnail({ concepts, edges, units: view.unitsByMap.get(map.id) ?? [], hierarchy })
      expect(out.boxes).toHaveLength(concepts.length)
      expect(out.lines).toHaveLength(edges.length)
      expect(
        out.boxes
          .filter((b) => b.root)
          .map((b) => b.id)
          .sort(),
      ).toEqual([...(hierarchy?.roots ?? [])].filter((id) => concepts.some((c) => c.id === id)).sort())
      inside(out)
    }
  })

  it('an empty map draws nothing', () => {
    expect(layoutThumbnail({ concepts: [], edges: [], units: [], hierarchy: undefined })).toEqual({
      boxes: [],
      bubbles: [],
      lines: [],
    })
  })

  it('a single concept sits in the middle of the card', () => {
    const one: Concept = { id: 'c1', mapId: 'm', name: 'One', description: '', x: 900, y: -40 }
    const { boxes } = layoutThumbnail({ concepts: [one], edges: [], units: [], hierarchy: undefined })
    expect(boxes[0]).toMatchObject({ x: THUMB_W / 2, y: THUMB_H / 2 })
  })

  it('a very large map draws its units as bubbles, one per unit, and keeps loose concepts as boxes', () => {
    const units: Unit[] = [0, 1, 2].map((i) => ({ id: `u${i}`, mapId: 'm', name: `U${i}`, collapsed: false }))
    const concepts: Concept[] = Array.from({ length: 70 }, (_, i) => ({
      id: `c${i}`,
      mapId: 'm',
      name: `C${i}`,
      description: '',
      x: (i % 10) * 200,
      y: Math.floor(i / 10) * 120,
      unitId: i < 66 ? `u${i % 3}` : undefined,
    }))
    const edges: ConceptEdge[] = [{ id: 'e1', mapId: 'm', from: 'c0', to: 'c1', label: '' }]
    const out = layoutThumbnail({ concepts, edges, units, hierarchy: undefined })
    expect(out.bubbles.map((b) => b.count).sort()).toEqual([22, 22, 22])
    expect(out.boxes).toHaveLength(4)
    inside(out)
  })
})
