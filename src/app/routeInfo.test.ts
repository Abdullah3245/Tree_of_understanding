import { describe, expect, it } from 'vitest'
import { describeRoute } from '@/app/routeInfo'

const names: Record<string, string> = { m_algorithms: 'Algorithms' }
const mapName = (id: string) => names[id]

describe('describeRoute', () => {
  it('describes Home', () => {
    const r = describeRoute('/', '', mapName)
    expect(r.kind).toBe('home')
    expect(r.crumbs.map((c) => c.label)).toEqual(['Home'])
  })

  it('describes a map and its Folders view', () => {
    const map = describeRoute('/map/m_algorithms', '', mapName)
    expect(map).toMatchObject({ kind: 'map', mapId: 'm_algorithms', view: 'map' })
    expect(map.crumbs.map((c) => c.label)).toEqual(['Your maps', 'Algorithms'])
    expect(map.title).toBe('Algorithms · Tree of Understanding')
    const folders = describeRoute('/map/m_algorithms', '?view=folders&concept=c_bfs', mapName)
    expect(folders.view).toBe('folders')
  })

  it('names a map that no longer exists', () => {
    expect(describeRoute('/map/m_gone', '', mapName).crumbs.at(-1)!.label).toBe('Missing map')
  })

  it('describes a library scope', () => {
    const r = describeRoute('/library/unlinked', '', mapName)
    expect(r).toMatchObject({ kind: 'library', scope: 'unlinked' })
    expect(r.crumbs.map((c) => c.label)).toEqual(['Library', 'Unlinked files'])
  })

  it('describes Settings, naming the section as the Settings page does', () => {
    const demo = describeRoute('/settings/demo', '', mapName)
    expect(demo.kind).toBe('settings')
    expect(demo.crumbs.map((c) => c.label)).toEqual(['Settings', 'Demo mode'])
    expect(describeRoute('/settings/lock', '', mapName).crumbs.at(-1)!.label).toBe('Lock screen')
    expect(describeRoute('/settings/workspace', '', mapName).crumbs.at(-1)!.label).toBe('Folder')
    // An unknown section, or an Object.prototype key, is just "Settings".
    expect(describeRoute('/settings/constructor', '', mapName).crumbs.map((c) => c.label)).toEqual([
      'Settings',
    ])
  })

  it('never puts a file name in the title (Demo mode, plan 50 §8)', () => {
    const r = describeRoute('/map/m_algorithms', '?file=Private%2Fdiary.md', mapName)
    expect(r.title).not.toContain('diary')
  })

  it('treats unknown paths as "other"', () => {
    expect(describeRoute('/nowhere', '', mapName)).toMatchObject({
      kind: 'other',
      title: 'Tree of Understanding',
    })
  })
})
