// Ports to src/lib/fs/{drop,open,integrity,sampleProvider}.test.ts (all run in the node environment: File, Blob, crypto.subtle are globals).
import { describe, expect, it } from 'vitest'
import { TOU_DRAG_MIME, acceptDrag, collectDrop, resolveDrop, setDragPaths } from '@/lib/fs/drop'
import { compareIntegrity, copiesOf, sha256Hex, snapshotIntegrity } from '@/lib/fs/integrity'
import { extractOfficeText } from '@/lib/fs/officeText'
import { buildOpenBlob, buildViewerHtml, nativeMime, sectionsToHtml } from '@/lib/fs/open'
import type { FileSystemProvider } from '@/lib/fs/provider'
import {
  buildSampleBytes,
  createSampleProvider,
  type SampleDataset,
  type SampleDoc,
} from '@/lib/fs/sampleProvider'
import { emptyIndex } from '@/lib/model/validate'
import { T0, wf } from '@/test/fixtures'

const content = (title: string) => ({
  title,
  sections: [
    {
      heading: 'Key idea',
      paragraphs: [`${title}: a priority queue replaces the FIFO queue.`, 'Tom & Jerry <b>'],
    },
  ],
})
const docs: SampleDoc[] = [
  { path: 'Algorithms/Notes/BFS_shortest_paths.pdf', daysAgo: 1, content: content('BFS & shortest paths') },
  {
    path: 'Algorithms/Lectures/Lecture 9 — Dijkstra.pptx',
    daysAgo: 2,
    minutes: 5,
    content: content('Dijkstra'),
  },
  { path: 'Algorithms/Practice/Practice set 3.docx', daysAgo: 4, content: content('Practice set 3') },
  { path: 'Algorithms/Notes/BFS notes.md', daysAgo: 3, content: content('BFS notes') },
  { path: 'Algorithms/Figures/graph.png', daysAgo: 6, seed: 4 },
  { path: 'Algorithms/Figures/photo.jpg', daysAgo: 7 },
]
const dataset: SampleDataset = {
  id: 'sample',
  name: 'Sample workspace',
  docs,
  buildIndex: () => emptyIndex('Sample workspace'),
}
const makeProvider = () => {
  const stored: Array<{ path: string; blob: Blob; modified: number }> = []
  return {
    stored,
    provider: createSampleProvider(dataset, {
      anchor: T0,
      imports: {
        list: async () => stored,
        put: async (r) => {
          stored.push(r)
        },
      },
    }),
  }
}

describe('sample provider', () => {
  it('lists virtual files with real sizes and stable fingerprints', async () => {
    const { provider } = makeProvider()
    const a = await provider.scan(),
      b = await provider.scan()
    expect(a.files.map((f) => f.path)).toEqual([
      'Algorithms/Figures/graph.png',
      'Algorithms/Figures/photo.jpg',
      'Algorithms/Lectures/Lecture 9 — Dijkstra.pptx',
      'Algorithms/Notes/BFS notes.md',
      'Algorithms/Notes/BFS_shortest_paths.pdf',
      'Algorithms/Practice/Practice set 3.docx',
    ])
    expect(a.files).toEqual(b.files)
    expect(a.files.find((f) => f.path.endsWith('.pptx'))).toMatchObject({
      kind: 'pptx',
      modified: T0 - 2 * 86_400_000 - 5 * 60_000,
    })
    expect(a.files.every((f) => f.size > 0)).toBe(true)
    expect(await provider.queryPermission()).toBe('granted')
    expect(provider.capabilities.writeIndex).toBe(false)
    expect(await provider.readIndex()).toBeNull()
  })
  it('getFile returns a real File with the right type, date and bytes', async () => {
    const { provider } = makeProvider()
    const pdf = await provider.getFile('Algorithms/Notes/BFS_shortest_paths.pdf')
    expect(pdf).toBeInstanceOf(File)
    expect(pdf).toMatchObject({
      name: 'BFS_shortest_paths.pdf',
      type: 'application/pdf',
      lastModified: T0 - 86_400_000,
    })
    expect(await pdf.slice(0, 8).text()).toBe('%PDF-1.4')
    expect(pdf.size).toBe((await provider.stat('Algorithms/Notes/BFS_shortest_paths.pdf'))!.size)
    const docx = await provider.getFile('Algorithms/Practice/Practice set 3.docx')
    expect(extractOfficeText(new Uint8Array(await docx.arrayBuffer()), 'docx')[0]!.paragraphs).toEqual([
      'Practice set 3',
      'Key idea',
      'Practice set 3: a priority queue replaces the FIFO queue.',
      'Tom & Jerry <b>',
    ])
    await expect(provider.getFile('nope.pdf')).rejects.toMatchObject({ code: 'not-found' })
  })
  it('imports are stored once and listed under Inbox/', async () => {
    const { provider, stored } = makeProvider()
    const file = new File(['my upload'], 'upload.txt', { lastModified: 123 })
    expect((await provider.importFile(file)).path).toBe('Inbox/upload.txt')
    expect((await provider.importFile(file)).path).toBe('Inbox/upload.txt')
    expect(
      (await provider.importFile(new File(['other bytes'], 'upload.txt', { lastModified: 456 }))).path,
    ).toBe('Inbox/upload (2).txt')
    expect(stored).toHaveLength(2)
    expect((await provider.scan()).files).toHaveLength(8)
    expect(await (await provider.getFile('Inbox/upload.txt')).text()).toBe('my upload')
  })
  it('every builder is deterministic', () => {
    for (const d of docs) expect(buildSampleBytes(d)).toEqual(buildSampleBytes(d))
  })
})

describe('integrity (R4)', () => {
  it('count + SHA-256 are identical before and after, and one copy exists', async () => {
    const { provider } = makeProvider()
    const before = await snapshotIntegrity(provider)
    const after = await snapshotIntegrity(provider)
    expect(before.fileCount).toBe(6)
    expect(before.digest).toMatch(/^[0-9a-f]{64}$/)
    expect(compareIntegrity(before, after)).toEqual({ identical: true, added: [], removed: [], changed: [] })
    expect(copiesOf(after, 'Algorithms/Notes/BFS_shortest_paths.pdf')).toEqual([
      'Algorithms/Notes/BFS_shortest_paths.pdf',
    ])
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
  it('detects an added copy, a removed file and a changed file', async () => {
    const { provider } = makeProvider()
    const before = await snapshotIntegrity(provider)
    const copy = await provider.getFile('Algorithms/Notes/BFS notes.md')
    await provider.importFile(new File([copy], 'BFS notes copy.md', { lastModified: 9 }))
    const after = await snapshotIntegrity(provider)
    expect(compareIntegrity(before, after)).toMatchObject({
      identical: false,
      added: ['Inbox/BFS notes copy.md'],
      removed: [],
      changed: [],
    })
    expect(copiesOf(after, 'Algorithms/Notes/BFS notes.md')).toEqual([
      'Algorithms/Notes/BFS notes.md',
      'Inbox/BFS notes copy.md',
    ])
    const tampered = { ...after, hashes: { ...after.hashes, 'Algorithms/Notes/BFS notes.md': 'x' } }
    delete (tampered.hashes as Record<string, string>)['Algorithms/Figures/graph.png']
    expect(compareIntegrity(after, tampered)).toMatchObject({
      removed: ['Algorithms/Figures/graph.png'],
      changed: ['Algorithms/Notes/BFS notes.md'],
    })
  })
})

describe('open in a new tab', () => {
  const fakeUrl = (b: Blob) => `blob:test/${b.type}`
  it('nativeMime never yields a scriptable type', () => {
    const mime = (p: string) => nativeMime(wf(p))
    expect([mime('a.pdf'), mime('a.png'), mime('a.JPG'), mime('a.md'), mime('a.txt')]).toEqual([
      'application/pdf',
      'image/png',
      'image/jpeg',
      'text/plain;charset=utf-8',
      'text/plain;charset=utf-8',
    ])
    // source-text formats are shown as text; HTML is shown as its source, never rendered
    expect([mime('a.csv'), mime('a.json'), mime('a.py'), mime('a.html')]).toEqual(
      Array(4).fill('text/plain;charset=utf-8'),
    )
    expect([mime('a.svg'), mime('a.docx'), mime('a.pptx'), mime('a.zip')]).toEqual([null, null, null, null])
  })
  it('every kind opens as a titled, script-free page; nothing is downloaded', async () => {
    const { provider } = makeProvider()
    const scan = new Map((await provider.scan()).files.map((f) => [f.path, f]))
    const open = async (p: string) => {
      const blob = await buildOpenBlob(await provider.getFile(p), scan.get(p)!, fakeUrl)
      expect(blob.type).toBe('text/html;charset=utf-8')
      const html = await blob.text()
      expect(html).toContain(`default-src 'none'`)
      expect(html).not.toContain('<script')
      expect(html).toContain(`<title>${p.split('/').at(-1)!.replace(/&/g, '&#38;')}</title>`)
      return html
    }
    expect(await open('Algorithms/Notes/BFS_shortest_paths.pdf')).toContain(
      '<iframe src="blob:test/application/pdf" title="BFS_shortest_paths.pdf"></iframe>',
    )
    expect(await open('Algorithms/Notes/BFS notes.md')).toMatch(/<pre>[^<]*BFS[^<]*<\/pre>/)
    const slides = await open('Algorithms/Lectures/Lecture 9 — Dijkstra.pptx')
    expect(slides).toContain(
      '<small>Slide 2</small><h2>Key idea</h2><p>Dijkstra: a priority queue replaces the FIFO queue.</p><p>Tom &#38; Jerry &#60;b&#62;</p>',
    )
  })
  it('images use the file’s own bytes; SVG is an inert data: image; text is escaped', async () => {
    const png = await buildOpenBlob(new File(['x'], 'g.png'), wf('A/g.png'), fakeUrl)
    expect(await png.text()).toContain('<img alt="g.png" src="blob:test/image/png">')
    const svg = await buildOpenBlob(
      new File(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], 'x.svg'),
      wf('x.svg'),
      fakeUrl,
    )
    expect(await svg.text()).toMatch(/<img alt="x.svg" src="data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+">/)
    const page = await buildOpenBlob(
      new File(['<b onclick=x>hi</b>'], 'page.html'),
      wf('Extra/page.html'),
      fakeUrl,
    )
    const html = await page.text()
    expect(html).toContain('<pre class="mono">&#60;b onclick=x&#62;hi&#60;/b&#62;</pre>')
    expect(html).toContain('<title>page.html</title>')
    const csv = await buildOpenBlob(new File(['a,b\n1,2'], 'data.csv'), wf('Extra/data.csv'), fakeUrl)
    expect(await csv.text()).toContain('a,b\n1,2')
  })
  it('a kind the browser cannot show gets a page that says so, with where the file is', async () => {
    const html = await (
      await buildOpenBlob(new File(['PK'], 'x.zip'), wf('Extra/x.zip', 2048), fakeUrl)
    ).text()
    expect(html).toContain('can’t be shown in the browser')
    expect(html).toContain('<strong>Extra/x.zip</strong>')
    expect(html).toContain('2.0 kB')
    const broken = await buildOpenBlob(new File(['not a zip'], 'bad.docx'), wf('bad.docx'), fakeUrl)
    expect(await broken.text()).toContain('could not be read')
  })
  it('viewer html escapes the file name; empty documents say so', () => {
    expect(buildViewerHtml(wf('A/<img onerror=x>.docx'), '')).toContain('&#60;img onerror=x&#62;.docx')
    expect(sectionsToHtml([{ paragraphs: [] }], false)).toContain('no readable text')
  })
})

describe('drop pipeline', () => {
  const scan = new Map(
    [wf('Algorithms/Notes/a.pdf', 100, T0), wf('Algorithms/Notes/b.md', 200, T0 + 5)].map((f) => [f.path, f]),
  )
  const provider = (resolve: (name: string) => string | null) =>
    ({ resolveHandle: async (h: FileSystemHandle) => resolve(h.name) }) as unknown as FileSystemProvider
  const event = (dt: Partial<DataTransfer>) => {
    let prevented = false
    return {
      e: {
        preventDefault: () => {
          prevented = true
        },
        dataTransfer: dt,
      } as unknown as DragEvent,
      prevented: () => prevented,
    }
  }
  const fileHandle = (file: File) =>
    ({ kind: 'file', name: file.name, getFile: async () => file }) as unknown as FileSystemFileHandle

  it('internal drags carry paths and ask for a link cursor', () => {
    const data: Record<string, string> = {}
    const dt = {
      setData: (k: string, v: string) => {
        data[k] = v
      },
      effectAllowed: 'none',
      types: [TOU_DRAG_MIME],
      dropEffect: 'none',
      getData: (k: string) => data[k] ?? '',
      items: [],
      files: [],
    } as unknown as DataTransfer
    setDragPaths({ dataTransfer: dt } as unknown as DragEvent, ['Algorithms/Notes/a.pdf', 'gone.pdf'])
    expect(dt.effectAllowed).toBe('link')
    const over = event(dt)
    expect(acceptDrag(over.e)).toBe(true)
    expect(dt.dropEffect).toBe('link')
    expect(over.prevented()).toBe(true)
    const collected = collectDrop(event(dt).e)
    expect(collected.paths).toEqual(['Algorithms/Notes/a.pdf', 'gone.pdf'])
    return expect(
      resolveDrop(
        collected,
        provider(() => null),
        scan,
      ),
    ).resolves.toEqual({ files: [{ status: 'inside', path: 'Algorithms/Notes/a.pdf' }], skippedFolders: 0 })
  })
  it('OS drags use the copy cursor; unrelated drags are refused', () => {
    const dt = { types: ['Files'], dropEffect: 'none' } as unknown as DataTransfer
    expect(acceptDrag(event(dt).e)).toBe(true)
    expect(dt.dropEffect).toBe('copy')
    expect(acceptDrag(event({ types: ['text/plain'] } as unknown as DataTransfer).e)).toBe(false)
  })
  it('handles are requested synchronously; inside via resolve, inside via fingerprint, outside, folders skipped', async () => {
    const inside = new File(['x'], 'a.pdf', { lastModified: 1 })
    const fingerprint = new File(['y'.repeat(200)], 'b.md', { lastModified: T0 + 5 })
    const outside = new File(['z'], 'From Desktop.pdf', { lastModified: 2 })
    const order: string[] = []
    const item = (h: unknown) => ({
      kind: 'file',
      getAsFileSystemHandle: () => {
        order.push('handle')
        return Promise.resolve(h)
      },
    })
    const dt = {
      getData: () => '',
      items: [
        item(fileHandle(inside)),
        item(fileHandle(fingerprint)),
        item(fileHandle(outside)),
        item({ kind: 'directory', name: 'Folder' }),
        { kind: 'string' },
      ],
      files: [inside, fingerprint, outside],
    } as unknown as DataTransfer
    const collected = collectDrop(event(dt).e)
    order.push('returned')
    expect(order).toEqual(['handle', 'handle', 'handle', 'handle', 'returned'])
    const result = await resolveDrop(
      collected,
      provider((name) => (name === 'a.pdf' ? 'Algorithms/Notes/a.pdf' : null)),
      scan,
    )
    expect(result.skippedFolders).toBe(1)
    expect(result.files).toEqual([
      { status: 'inside', path: 'Algorithms/Notes/a.pdf' },
      { status: 'inside', path: 'Algorithms/Notes/b.md' },
      { status: 'outside', file: outside },
    ])
  })
  it('without getAsFileSystemHandle the File list is used', async () => {
    const outside = new File(['z'], 'plain.pdf')
    const dt = { getData: () => '', items: [{ kind: 'file' }], files: [outside] } as unknown as DataTransfer
    const result = await resolveDrop(
      collectDrop(event(dt).e),
      provider(() => null),
      scan,
    )
    expect(result.files).toEqual([{ status: 'outside', file: outside }])
  })
})
