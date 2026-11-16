import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MotionGlobalConfig } from 'motion/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { hydrateStarter, store } from '@/app/testing'
import { Toaster } from '@/app/Toaster'
import { workColumnCentre } from '@/app/workColumn'
import { useAppStore } from '@/lib/store'

const BFS_NOTE = 'Algorithms/Notes/BFS_shortest_paths.pdf'

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true
})

beforeEach(() => {
  hydrateStarter()
  act(() => useAppStore.setState({ toasts: [] }))
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

const notifications = () => screen.getByRole('region', { name: 'Notifications' })

describe('Toaster', () => {
  it('keeps at most three toasts, newest in front', () => {
    render(<Toaster />)
    act(() => {
      for (const n of [1, 2, 3, 4]) store().pushToast({ kind: 'info', message: `Toast ${n}` })
    })
    expect(store().toasts).toHaveLength(3)
    expect(screen.queryByText('Toast 1')).toBeNull()
    const front = notifications().querySelector('li[data-depth="0"]')!
    expect(within(front as HTMLElement).getByText('Toast 4')).toBeInTheDocument()
  })

  it('closes each toast after 6 seconds', () => {
    render(<Toaster />)
    act(() => store().pushToast({ kind: 'success', message: 'Map created.' }))
    expect(screen.getByText('Map created.')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(5900))
    expect(store().toasts).toHaveLength(1)
    act(() => vi.advanceTimersByTime(200))
    expect(store().toasts).toHaveLength(0)
  })

  it('pauses the timers while the stack is hovered, and resumes with the time that was left', () => {
    render(<Toaster />)
    act(() => store().pushToast({ kind: 'info', message: 'Paused toast' }))
    act(() => vi.advanceTimersByTime(4000))
    const list = notifications().querySelector('ol')!
    fireEvent.pointerEnter(list)
    act(() => vi.advanceTimersByTime(20_000))
    expect(store().toasts).toHaveLength(1)
    fireEvent.pointerLeave(list)
    act(() => vi.advanceTimersByTime(1500))
    expect(store().toasts).toHaveLength(1)
    act(() => vi.advanceTimersByTime(600))
    expect(store().toasts).toHaveLength(0)
  })

  it('pauses while a toast holds keyboard focus', () => {
    render(<Toaster />)
    act(() => store().pushToast({ kind: 'info', message: 'Focus toast' }))
    act(() => screen.getByRole('button', { name: 'Dismiss notification' }).focus())
    act(() => vi.advanceTimersByTime(10_000))
    expect(store().toasts).toHaveLength(1)
  })

  it('offers Undo for the latest change and undoes it', () => {
    render(<Toaster />)
    act(() => void store().linkFile(BFS_NOTE, 'c_dijkstra'))
    expect(store().past).toHaveLength(1)
    const undo = screen.getByRole('button', { name: /^Undo/ })
    act(() => fireEvent.click(undo))
    expect(store().past).toHaveLength(0)
    // The undo replaces the original toast with its own "Undone" toast, which offers Redo.
    expect(store().toasts).toHaveLength(1)
    expect(store().toasts[0]).toMatchObject({ action: 'redo' })
    expect(screen.getByRole('button', { name: /^Redo/ })).toBeInTheDocument()
  })

  it('hides Undo once a newer change sits on top of the history', () => {
    render(<Toaster />)
    act(() => void store().linkFile(BFS_NOTE, 'c_dijkstra'))
    expect(screen.getByRole('button', { name: /^Undo/ })).toBeInTheDocument()
    act(() => store().moveConcept('c_graph', 10, 10)) // a silent change: no toast of its own
    expect(store().toasts).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull()
  })

  it('shows no Undo in a read-only tab', () => {
    render(<Toaster />)
    act(() => void store().linkFile(BFS_NOTE, 'c_dijkstra'))
    act(() => useAppStore.setState({ readOnly: true }))
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull()
  })
})

describe('toast placement', () => {
  const rect = (left: number, width: number, top = 48, height = 720) =>
    ({ left, right: left + width, width, top, bottom: top + height, height, x: left, y: top }) as DOMRect

  it('centres on the working column, left of a docked details panel', () => {
    const main = document.createElement('main')
    main.id = 'main'
    const aside = document.createElement('aside')
    main.append(aside)
    document.body.append(main)
    main.getBoundingClientRect = () => rect(264, 1016) // sidebar 264 px, window 1280 px
    aside.getBoundingClientRect = () => rect(900, 380)
    expect(workColumnCentre()).toBe((264 + 900) / 2)
    render(<Toaster />)
    act(() => store().pushToast({ kind: 'success', message: 'Linked.' }))
    const region = notifications()
    expect(region).toHaveAttribute('data-placement', 'column')
    expect(region.style.left).toBe(`${(264 + 900) / 2 - 190}px`)
    main.remove()
  })

  it('falls back to the bottom-right corner when there is no working column', () => {
    render(<Toaster />)
    act(() => store().pushToast({ kind: 'info', message: 'Hello' }))
    expect(notifications()).toHaveAttribute('data-placement', 'corner')
  })
})
