import * as lucide from 'lucide-react'
import { describe, expect, it } from 'vitest'
import { CORE_ICONS, ICONS } from '@/components/ui/icons'
import { EMPTY } from '@/lib/copy'

// Plan 60 §4 accept: every name imported from 'lucide-react' in src/**/*.tsx is a key of ICONS.
const TYPE_ONLY = new Set(['LucideIcon', 'LucideProps', 'IconNode'])

// Every .tsx source under src/, as text (Vite's ?raw glob: no Node APIs needed in the browser-typed test project).
const SOURCES = import.meta.glob<string>('/src/**/*.tsx', { query: '?raw', import: 'default', eager: true })

function lucideImports(source: string): string[] {
  const names: string[] = []
  for (const m of source.matchAll(/import\s*(type\s*)?\{([^}]*)\}\s*from\s*['"]lucide-react['"]/g)) {
    if (m[1]) continue
    for (const part of m[2].split(',')) {
      const raw = part.trim()
      if (!raw || raw.startsWith('type ')) continue
      const name = raw.split(/\s+as\s+/)[0]
      if (!TYPE_ONLY.has(name)) names.push(name)
    }
  }
  return names
}

describe('icons', () => {
  it('lists every Lucide icon imported by a .tsx file', () => {
    const missing: string[] = []
    expect(Object.keys(SOURCES).length).toBeGreaterThan(20)
    for (const [file, source] of Object.entries(SOURCES)) {
      for (const name of lucideImports(source)) if (!(name in ICONS)) missing.push(`${name} (${file})`)
    }
    expect(missing).toEqual([])
  })

  it('never uses the Lucide Map icon (it shadows the global Map)', () => {
    expect('Map' in ICONS).toBe(false)
  })

  it('has the 13 core icons in brief order, plus zoom out', () => {
    expect(CORE_ICONS.map((c) => c.name)).toEqual([
      'home',
      'map',
      'folder',
      'file',
      'search',
      'link',
      'unlink',
      'lock',
      'shield',
      'star',
      'filter',
      'upload',
      'zoom',
      'zoom out',
    ])
  })

  it('maps each key to the Lucide icon of that name', () => {
    const exports = lucide as unknown as Record<string, unknown>
    for (const [name, icon] of Object.entries(ICONS)) expect(icon, name).toBe(exports[name])
  })

  it('resolves every icon named in EMPTY copy', () => {
    for (const [key, copy] of Object.entries(EMPTY)) expect(ICONS[copy.icon], key).toBeDefined()
  })
})
