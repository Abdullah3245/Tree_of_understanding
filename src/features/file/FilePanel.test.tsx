import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { hydrateSample } from '@/features/linking/test-utils'
import { BFS_NOTE_PATH } from '@/lib/sample/datasets/course'
import { useAppStore } from '@/lib/store'
import { FilePanel } from './FilePanel'
import { readPdfPreview, type PreviewGetDocument } from './pdfPreviewCore'
import type { PreviewDeps } from './preview'

vi.mock('@/lib/persist', () => ({
  workspace: {
    getFile: vi.fn(async () => {
      throw new Error('not used: the test passes previewDeps')
    }),
    openFile: vi.fn(async () => 'opened'),
    importFiles: vi.fn(async () => []),
    confirmLink: vi.fn(async () => 1),
    provider: vi.fn(),
  },
}))

let deps: PreviewDeps
beforeEach(async () => {
  const provider = await hydrateSample()
  deps = {
    getFile: (path) => provider.getFile(path),
    cachedText: async () => null,
    extractPdf: async (bytes) =>
      readPdfPreview(getDocument as unknown as PreviewGetDocument, new Uint8Array(bytes)),
  }
})

const onMap = `/map/m_algorithms?concept=c_bfs&file=${encodeURIComponent(BFS_NOTE_PATH)}`

function renderPanel(at = onMap, onBack = vi.fn()) {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <FilePanel path={BFS_NOTE_PATH} onBack={onBack} previewDeps={deps} />
    </MemoryRouter>,
  )
}

describe('FilePanel', () => {
  it('previews the real contents of the BFS note', async () => {
    renderPanel()
    expect(screen.getByRole('heading', { level: 2, name: 'BFS_shortest_paths.pdf' })).toBeInTheDocument()
    expect(
      await screen.findByText(/a priority queue replaces the FIFO queue/, {}, { timeout: 10_000 }),
    ).toBeInTheDocument()
  }, 15_000)

  it('"Link to another concept" starts link mode on the map', async () => {
    const user = userEvent.setup()
    const startLinking = vi.spyOn(useAppStore.getState(), 'startLinking')
    renderPanel()
    await user.click(screen.getByRole('button', { name: 'Link to another concept' }))
    expect(startLinking).toHaveBeenCalledWith([BFS_NOTE_PATH])
    expect(useAppStore.getState().linking).toEqual({ paths: [BFS_NOTE_PATH] })
    const waiting = screen.getByRole('button', { name: 'Choosing a concept…' })
    expect(waiting).toHaveAttribute('aria-disabled', 'true')
    // The same element as the trigger (focus returns to it, D26), and a live Cancel beside it.
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(useAppStore.getState().linking).toBeNull()
    expect(screen.getByRole('button', { name: 'Link to another concept' })).toBe(waiting)
  })

  it('puts focus on the file title when it opens', () => {
    renderPanel()
    expect(screen.getByRole('heading', { level: 2, name: 'BFS_shortest_paths.pdf' })).toHaveFocus()
  })

  it('outside the map, linking opens the concept picker instead', async () => {
    const user = userEvent.setup()
    renderPanel('/library')
    await user.click(screen.getByRole('button', { name: 'Link to another concept' }))
    expect(await screen.findByRole('dialog', { name: 'Choose a concept.' })).toBeInTheDocument()
    expect(useAppStore.getState().linking).toBeNull()
  })

  it('lists the linked concepts with their labels and goes back', async () => {
    const user = userEvent.setup()
    const onBack = vi.fn()
    renderPanel(onMap, onBack)
    const names = useAppStore.getState().index.files[BFS_NOTE_PATH]!.links.length
    expect(screen.getAllByRole('button', { name: /^Unlink file from / })).toHaveLength(names)
    await user.click(screen.getByRole('button', { name: /^Back to / }))
    expect(onBack).toHaveBeenCalledOnce()
  })
})
