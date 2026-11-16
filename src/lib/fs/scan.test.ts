import { describe, expect, it } from 'vitest'
import { createPool, scanDirectory, shouldSkip } from '@/lib/fs/scan'
import { T0 } from '@/test/fixtures'

/* ── a fake FileSystemDirectoryHandle tree ─────────────────────────────── */
type Tree = { [name: string]: Tree | number }
let inFlight = 0
let maxInFlight = 0
function fakeDir(name: string, tree: Tree): FileSystemDirectoryHandle {
  const children = Object.entries(tree).map(([n, v]) =>
    typeof v === 'number'
      ? ({
          kind: 'file',
          name: n,
          getFile: async () => {
            inFlight++
            maxInFlight = Math.max(maxInFlight, inFlight)
            await new Promise((r) => setTimeout(r, 1))
            inFlight--
            return { size: v, lastModified: T0 + v, name: n } as File
          },
        } as unknown as FileSystemFileHandle)
      : fakeDir(n, v),
  )
  return {
    kind: 'directory',
    name,
    async *entries() {
      for (const c of children)
        yield [c.name, c] as [string, FileSystemFileHandle | FileSystemDirectoryHandle]
    },
  } as unknown as FileSystemDirectoryHandle
}

describe('scan', () => {
  it('skip rules', () => {
    expect(shouldSkip('.DS_Store', 'file', 0)).toBe(true)
    expect(shouldSkip('.git', 'directory', 0)).toBe(true)
    expect(shouldSkip('node_modules', 'directory', 2)).toBe(true)
    expect(shouldSkip('~$Lecture 7.docx', 'file', 1)).toBe(true)
    // the Lab's answer key at the root is not a course file (D21); a file of that name deeper down is
    expect(shouldSkip('r10-expected.json', 'file', 0)).toBe(true)
    expect(shouldSkip('r10-expected.json', 'file', 1)).toBe(false)
    expect(shouldSkip('tree-of-understanding.tou', 'file', 0)).toBe(true)
    expect(shouldSkip('tree-of-understanding.tou.crswap', 'file', 0)).toBe(true)
    expect(shouldSkip('notes.tou', 'file', 2)).toBe(false)
    expect(shouldSkip('Lecture 7.pdf', 'file', 1)).toBe(false)
  })
  it('lists nested files sorted, with kind/size/modified, skipping litter, with bounded concurrency', async () => {
    const tree: Tree = {
      'tree-of-understanding.tou': 10,
      '.DS_Store': 1,
      '.git': { HEAD: 1 },
      Algorithms: {
        Notes: { 'b.md': 20, 'A.pdf': 30, '~$lock.docx': 1 },
        Lectures: { 'L1.pptx': 40, Week: { 'fig.PNG': 50 } },
      },
      'readme.txt': 5,
    }
    for (let i = 0; i < 300; i++) ((tree.Algorithms as Tree).Lectures as Tree)[`slide-${i}.jpg`] = 100 + i
    maxInFlight = 0
    const { result, fileHandles, dirHandles } = await scanDirectory(fakeDir('School', tree), {
      concurrency: 16,
    })
    expect(result.files).toHaveLength(305)
    expect(result.files.slice(0, 3).map((f) => f.path)).toEqual([
      'Algorithms/Lectures/L1.pptx',
      'Algorithms/Lectures/slide-0.jpg',
      'Algorithms/Lectures/slide-1.jpg',
    ])
    expect(result.files.find((f) => f.path === 'Algorithms/Lectures/Week/fig.PNG')).toEqual({
      path: 'Algorithms/Lectures/Week/fig.PNG',
      name: 'fig.PNG',
      ext: 'png',
      kind: 'image',
      size: 50,
      modified: T0 + 50,
    })
    expect(result.files.some((f) => f.path.includes('.git') || f.name.endsWith('.tou'))).toBe(false)
    expect(maxInFlight).toBeLessThanOrEqual(16)
    expect(maxInFlight).toBeGreaterThan(4)
    expect(fileHandles.size).toBe(305)
    expect([...dirHandles.keys()].sort()).toEqual([
      '',
      'Algorithms',
      'Algorithms/Lectures',
      'Algorithms/Lectures/Week',
      'Algorithms/Notes',
    ])
    expect(result.truncated).toBe(false)
  })
  it('truncates at maxFiles and honours abort', async () => {
    const tree: Tree = {}
    for (let i = 0; i < 50; i++) tree[`f${i}.md`] = i + 1
    expect((await scanDirectory(fakeDir('r', tree), { maxFiles: 20 })).result).toMatchObject({
      truncated: true,
    })
    const ac = new AbortController()
    ac.abort()
    await expect(scanDirectory(fakeDir('r', tree), { signal: ac.signal })).rejects.toMatchObject({
      name: 'AbortError',
    })
  })
  it('pool never exceeds its limit', async () => {
    let active = 0,
      peak = 0
    const pool = createPool(3)
    await Promise.all(
      Array.from({ length: 20 }, () =>
        pool(async () => {
          active++
          peak = Math.max(peak, active)
          await new Promise((r) => setTimeout(r, 2))
          active--
        }),
      ),
    )
    expect(peak).toBe(3)
  })
})
