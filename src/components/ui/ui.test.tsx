import * as React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Search } from 'lucide-react'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { CONCEPT_NODE_STATES, ConceptNodeShape } from '@/components/ui/concept-node'
import { Count } from '@/components/ui/count'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { EmptyState, emptyFromCopy } from '@/components/ui/empty-state'
import { FileRow } from '@/components/ui/file-row'
import { CharCount, FieldError, SearchField } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { Progress } from '@/components/ui/progress'
import { Segmented } from '@/components/ui/segmented'
import { Switch } from '@/components/ui/switch'
import { ToastCard } from '@/components/ui/toast-card'
import { EMPTY } from '@/lib/copy'
import { TOU_DRAG_MIME } from '@/lib/fs/drop'
import type { FileEntry } from '@/lib/model/types'

// Plan 60 §4 accept list, plus a few cheap guards for the states other areas rely on.
const FILE: FileEntry = {
  path: 'Algorithms/Notes/bfs.pdf',
  name: 'bfs.pdf',
  ext: 'pdf',
  kind: 'pdf',
  size: 245_000,
  modified: 0,
  links: [],
  conceptIds: ['c1', 'c2'],
  mapIds: ['m1'],
  starred: false,
  private: false,
  note: false,
  missing: false,
  blurPreview: false,
  hasLock: false,
  locked: false,
}

describe('Button', () => {
  it('forwards its ref to the <button>', () => {
    const ref = React.createRef<HTMLButtonElement>()
    render(<Button ref={ref}>Save</Button>)
    expect(ref.current).toBeInstanceOf(HTMLButtonElement)
    expect(ref.current).toHaveAttribute('type', 'button')
  })

  it('shows a spinner with aria-busy while loading, keeps its accessible name and ignores clicks', async () => {
    const onClick = vi.fn()
    render(
      <Button loading onClick={onClick}>
        Save changes
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Save changes' })
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(button.querySelector('svg')).not.toBeNull()
    await userEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
    // Not `disabled`: focus stays on the button while the work finishes.
    expect(button).toBeEnabled()
  })
})

describe('Chip', () => {
  it('gives its remove button the label it was given', async () => {
    const onRemove = vi.fn()
    render(
      <Chip onRemove={onRemove} removeLabel="Unlink file from BFS">
        BFS
      </Chip>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Unlink file from BFS' }))
    expect(onRemove).toHaveBeenCalledOnce()
  })
})

describe('Switch', () => {
  it('toggles aria-checked', async () => {
    render(<Switch aria-label="Blur note previews" />)
    const sw = screen.getByRole('switch', { name: 'Blur note previews' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(sw)
    expect(sw).toHaveAttribute('aria-checked', 'true')
  })
})

describe('FileRow', () => {
  it('puts the file paths on the application/x-tou-files payload when dragged', () => {
    const data: Record<string, string> = {}
    const dataTransfer = {
      setData: (k: string, v: string) => {
        data[k] = v
      },
      effectAllowed: 'none',
    }
    render(<FileRow file={FILE} dragPaths={[FILE.path]} />)
    const row = screen.getByRole('button', { name: /bfs\.pdf/ })
    expect(row).toHaveAttribute('draggable', 'true')
    fireEvent.dragStart(row, { dataTransfer })
    expect(TOU_DRAG_MIME).toBe('application/x-tou-files')
    expect(JSON.parse(data[TOU_DRAG_MIME])).toEqual([FILE.path])
    expect(dataTransfer.effectAllowed).toBe('link')
  })

  it('is not draggable without dragPaths', () => {
    render(<FileRow file={FILE} />)
    expect(screen.getByRole('button', { name: /bfs\.pdf/ })).not.toHaveAttribute('draggable', 'true')
  })
})

describe('Segmented', () => {
  function Harness() {
    const [value, setValue] = React.useState<'1' | '2' | 'all'>('1')
    return (
      <Segmented<'1' | '2' | 'all'>
        aria-label="Focus depth"
        value={value}
        onValueChange={setValue}
        options={[
          { value: '1', label: '1 step' },
          { value: '2', label: '2 steps' },
          { value: 'all', label: 'All' },
        ]}
      />
    )
  }

  it('moves the selection with the arrow keys and keeps one tab stop', async () => {
    render(<Harness />)
    const first = screen.getByRole('radio', { name: '1 step' })
    expect(first).toHaveAttribute('aria-checked', 'true')
    expect(screen.getAllByRole('radio').filter((r) => r.tabIndex === 0)).toHaveLength(1)
    first.focus()
    await userEvent.keyboard('{ArrowRight}')
    const second = screen.getByRole('radio', { name: '2 steps' })
    expect(second).toHaveAttribute('aria-checked', 'true')
    expect(second).toHaveFocus()
    await userEvent.keyboard('{End}')
    expect(screen.getByRole('radio', { name: 'All' })).toHaveAttribute('aria-checked', 'true')
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: '1 step' })).toHaveAttribute('aria-checked', 'true')
  })
})

describe('Kbd', () => {
  it('renders "Ctrl" for mod when not on macOS, and ⌘ on macOS', () => {
    const { rerender, container } = render(<Kbd keys="mod+k" mac={false} />)
    expect(container).toHaveTextContent('Ctrl')
    expect(container.querySelectorAll('kbd')).toHaveLength(2)
    rerender(<Kbd keys="mod+k" mac />)
    expect(container).toHaveTextContent('⌘')
  })
})

describe('ConceptNodeShape', () => {
  it('renders every state with its title', () => {
    for (const state of CONCEPT_NODE_STATES) {
      const { container, unmount } = render(
        <svg>
          <ConceptNodeShape title="Breadth-first search" fileCount={3} width={200} state={state} />
        </svg>,
      )
      expect(container.querySelector(`[data-state="${state}"]`), state).not.toBeNull()
      expect(container).toHaveTextContent('Breadth-first search')
      unmount()
    }
  })

  it('forwards its ref to the SVG group', () => {
    const ref = React.createRef<SVGGElement>()
    render(
      <svg>
        <ConceptNodeShape ref={ref} title="Queue" fileCount={1} width={160} state="default" />
      </svg>,
    )
    expect(ref.current?.tagName).toBe('g')
  })
})

describe('Dialog', () => {
  it('returns focus to its trigger when closed', async () => {
    render(
      <Dialog>
        <DialogTrigger asChild>
          <Button>Rename map</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>Rename map</DialogTitle>
          <DialogDescription>Give the map a short name.</DialogDescription>
        </DialogContent>
      </Dialog>,
    )
    const trigger = screen.getByRole('button', { name: 'Rename map' })
    await userEvent.click(trigger)
    expect(screen.getByRole('dialog', { name: 'Rename map' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Close dialog' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(trigger).toHaveFocus()
  })
})

describe('Inputs', () => {
  it('SearchField clears with its button and keeps focus in the field', async () => {
    function Harness() {
      const [q, setQ] = React.useState('graph')
      return <SearchField aria-label="Search files" value={q} onValueChange={setQ} shortcut="mod+k" />
    }
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    const input = screen.getByRole('searchbox', { name: 'Search files' })
    expect(input).toHaveValue('')
    expect(input).toHaveFocus()
  })

  it('CharCount turns danger over the limit and FieldError renders nothing when empty', () => {
    const { container } = render(
      <>
        <CharCount value={'x'.repeat(61)} max={60} />
        <FieldError id="err" />
      </>,
    )
    expect(container).toHaveTextContent('61 / 60')
    expect(container.querySelector('#err')).toBeNull()
  })
})

describe('Feedback', () => {
  it('ToastCard shows Undo only while it can act, and errors are alerts', () => {
    const toast = {
      id: 1,
      kind: 'success' as const,
      message: 'Linked to BFS.',
      action: 'undo' as const,
      duration: 6000,
    }
    const { rerender } = render(<ToastCard toast={toast} canAct onAction={() => {}} onDismiss={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent('Linked to BFS.')
    expect(screen.getByRole('button', { name: /Undo/ })).toBeInTheDocument()
    rerender(
      <ToastCard
        toast={{ ...toast, kind: 'error' }}
        canAct={false}
        onAction={() => {}}
        onDismiss={() => {}}
      />,
    )
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Undo/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Dismiss notification' })).toBeInTheDocument()
  })

  it('Banner is an alert only for danger', () => {
    const { rerender } = render(
      <Banner tone="info" icon={Search}>
        Text search is getting ready.
      </Banner>,
    )
    expect(screen.queryByRole('alert')).toBeNull()
    rerender(
      <Banner tone="danger" icon={Search}>
        Couldn&apos;t read Algorithms.
      </Banner>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('read Algorithms')
  })

  it('Progress is determinate with a value and indeterminate without', () => {
    const { rerender } = render(<Progress label="Reading text" value={3} max={12} />)
    const bar = screen.getByRole('progressbar', { name: 'Reading text' })
    expect(bar).toHaveAttribute('aria-valuenow', '3')
    rerender(<Progress label="Reading text" />)
    expect(bar).not.toHaveAttribute('aria-valuenow')
    expect(bar).toHaveAttribute('data-state', 'indeterminate')
  })

  it('Count shows its number and EmptyState resolves copy icons', () => {
    render(
      <>
        <Count value={4} label="4 files" />
        <EmptyState {...emptyFromCopy(EMPTY.library)} />
      </>,
    )
    expect(screen.getByLabelText('4 files')).toHaveTextContent('4')
    expect(screen.getByRole('heading', { name: 'No files found.' })).toBeInTheDocument()
  })
})
