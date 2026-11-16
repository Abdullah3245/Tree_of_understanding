// src/features/map/scene.test.ts — placeEdges on every starter map: each edge has geometry and a pill, and no pill
// sits on a concept box (plan 30 §4).
import { describe, expect, it } from 'vitest'
import { buildScene } from '@/lib/graph/clusters'
import { PILL_H, bubbleWidth, nodeWidth, truncateToWidth, NODE_TEXT_MAX } from '@/lib/graph/geometry'
import { createSampleProvider } from '@/lib/fs/sampleProvider'
import { courseDataset } from '@/lib/sample/datasets/course'
import { T0 } from '@/test/fixtures'
import { placeEdges } from '@/features/map/hooks/useMapScene'
import { measure } from '@/features/map/measure'

async function sampleIndex() {
  const provider = createSampleProvider(courseDataset, {
    anchor: T0,
    imports: { list: async () => [], put: async () => undefined },
  })
  return courseDataset.buildIndex((await provider.scan()).files)
}

describe('placeEdges on the starter maps', async () => {
  const index = await sampleIndex()
  it('has at least three starter maps', () => {
    expect(index.maps.length).toBeGreaterThanOrEqual(3)
  })
  for (const map of index.maps) {
    it(`${map.name}: every pill is clear of every concept box`, () => {
      const concepts = index.concepts.filter((c) => c.mapId === map.id)
      const scene = buildScene({
        concepts,
        edges: index.edges.filter((e) => e.mapId === map.id),
        units: index.units.filter((u) => u.mapId === map.id).map((u) => ({ ...u, collapsed: false })),
        conceptWidth: (c) => nodeWidth(measure.title(truncateToWidth(c.name, NODE_TEXT_MAX, measure.title))),
        bubbleWidth: (u) => bubbleWidth(measure.bubble(u.name)),
      })
      const geo = placeEdges(scene)
      expect(geo.size).toBe(scene.edges.length)
      for (const [key, g] of geo) {
        expect(g.d, key).toMatch(/^M/)
        for (const box of scene.boxes.values()) {
          const apart =
            Math.abs(g.pill.x - box.x) >= (g.pillW + box.w) / 2 ||
            Math.abs(g.pill.y - box.y) >= (PILL_H + box.h) / 2
          expect(apart, `${key} pill overlaps ${box.id}`).toBe(true)
        }
      }
    })
  }
})
