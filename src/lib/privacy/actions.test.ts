import { DEFAULT_PREFERENCES, EMPTY_LOCAL } from '@/lib/model/types'
import { PRIVACY_TOAST, leaveDemo, markFiles, setDemo } from '@/lib/privacy/actions'
import { resetLockForTests, setPasscode } from '@/lib/privacy/lock'
import { createAppStore, selectView, type AppState } from '@/lib/store'
import { T0, scanFiles, starter } from '@/test/fixtures'

const DIARY = 'Algorithms/Notes/Private diary.md' // private + note in the fixture
const BFS_NOTE = 'Algorithms/Notes/BFS_shortest_paths.pdf'
const LECTURE = 'Algorithms/Lectures/Lecture 9 - Dijkstra.pdf' // on disk, no record yet
const HOMEWORK = 'Inbox/HW3_solutions.pdf'
let store: ReturnType<typeof createAppStore>
const s = (): AppState => store.getState()
const view = () => selectView(s())
const lastToast = () => s().toasts.at(-1)

beforeEach(() => {
  store = createAppStore()
  s().hydrate({
    source: { id: 'sample', kind: 'sample', name: 'Sample workspace' },
    index: starter(),
    scan: { files: scanFiles(), scannedAt: T0, durationMs: 3, truncated: false },
    local: EMPTY_LOCAL,
    prefs: DEFAULT_PREFERENCES,
    connection: 'connected',
  })
})

describe('setDemo', () => {
  it('switches Demo mode, says what it did, and is a no-op when nothing changes', () => {
    expect(setDemo(false, store)).toBe(false)
    expect(setDemo(true, store)).toBe(true)
    expect(s().prefs.demoMode).toBe(true)
    expect(view().fileByPath.has(DIARY)).toBe(false)
    expect(view().displayName).toBe('Demo Student')
    expect(lastToast()).toMatchObject({
      kind: 'info',
      message: 'Demo mode is on. 1 private file hidden, 0 note previews blurred.',
    })
    expect(lastToast()!.action).toBeUndefined()
    expect(setDemo(true, store)).toBe(false)
    expect(setDemo(false, store)).toBe(true)
    expect(lastToast()!.message).toBe(PRIVACY_TOAST.demoOff)
    expect(view().fileByPath.has(DIARY)).toBe(true)
  })

  it('empties the undo history when it turns on, so Undo cannot bring a hidden file back', () => {
    s().setFilePrivate(BFS_NOTE, true) // undoable, in this session
    s().linkFile(HOMEWORK, 'c_dijkstra')
    expect(s().past).toHaveLength(2)
    const index = s().index
    setDemo(true, store)
    expect(s().index).toBe(index) // the same document object: nothing to save
    expect(s().past).toEqual([])
    expect(s().future).toEqual([])
    expect(s().undo()).toBe(false)
    expect(view().fileByPath.has(BFS_NOTE)).toBe(false)
    // work done during the demo is undoable as usual
    s().linkFile(HOMEWORK, 'c_bfs')
    expect(s().undo()).toBe(true)
    expect(view().fileByPath.has(BFS_NOTE)).toBe(false)
  })

  it('leaves the history alone when it turns off', () => {
    setDemo(true, store)
    s().linkFile(HOMEWORK, 'c_bfs')
    setDemo(false, store)
    expect(s().past).toHaveLength(1)
  })

  it('reaches every subscriber in one synchronous pass with the final view', () => {
    const seen: Array<{ demo: boolean; hasDiary: boolean; name: string }> = []
    const stop = store.subscribe(selectView, (v) =>
      seen.push({ demo: v.demo, hasDiary: v.fileByPath.has(DIARY), name: v.displayName }),
    )
    setDemo(true, store)
    stop()
    expect(seen).toEqual([{ demo: true, hasDiary: false, name: 'Demo Student' }]) // one view change, already complete
  })
})

describe('leaving Demo mode', () => {
  const mem = () => {
    const data = new Map<string, string>()
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    }
  }
  beforeEach(() => resetLockForTests())
  it('drops toasts and selection that may name a private file, in one update', () => {
    s().linkFile(HOMEWORK, 'c_dijkstra') // leaves an undo toast and lastLinked
    s().startLinking([DIARY])
    let calls = 0
    const stop = store.subscribe(() => calls++)
    setDemo(true, store)
    stop()
    expect(calls).toBe(2) // the switch itself, then its own toast; the view changed once
    expect(s().toasts).toHaveLength(1)
    expect(s().linking).toBeNull()
    expect(s().lastLinked).toBeNull()
  })
  it('turns off freely without a passcode', async () => {
    setDemo(true, store)
    expect(await leaveDemo(undefined, store)).toEqual({ ok: true })
    expect(s().prefs.demoMode).toBe(false)
  })
  it('asks for the passcode when one is set, through the shared throttle', async () => {
    const deps = { session: mem(), local: mem(), iterations: 1000 }
    await setPasscode('2580', { ...deps, store })
    setDemo(true, store)
    expect(await leaveDemo('1111', store, deps)).toMatchObject({
      ok: false,
      reason: 'wrong',
      attemptsLeft: 4,
    })
    expect(s().prefs.demoMode).toBe(true)
    expect(await leaveDemo(undefined, store, deps)).toMatchObject({
      ok: false,
      reason: 'wrong',
      attemptsLeft: 3,
    })
    expect(await leaveDemo('2580', store, deps)).toEqual({ ok: true })
    expect(s().prefs.demoMode).toBe(false)
  })
})

describe('markFiles', () => {
  it('marks one file silently and creates the record when the file had none', () => {
    expect(markFiles([LECTURE], 'private', true, store)).toBe(1)
    expect(s().index.files[LECTURE]).toMatchObject({ private: true, links: [], size: 20000 })
    expect(s().toasts).toEqual([])
    expect(s().past.at(-1)!.label).toBe('Mark private')
    expect(markFiles([LECTURE], 'private', true, store)).toBe(0) // already private: no history entry
    expect(s().past).toHaveLength(1)
    expect(markFiles([LECTURE], 'private', false, store)).toBe(1)
    expect(s().index.files[LECTURE]).toBeUndefined() // a record with no links and no flags is removed
  })

  it('marks several files as one undo step with one toast', () => {
    expect(markFiles([LECTURE, BFS_NOTE, BFS_NOTE, DIARY, 'Not/on/disk.md'], 'note', true, store)).toBe(2) // DIARY is one already
    expect(s().past).toHaveLength(1)
    expect(lastToast()).toMatchObject({ message: '2 files marked as personal notes.', action: 'undo' })
    expect(view().fileByPath.get(BFS_NOTE)!.note).toBe(true)
    s().undo()
    expect(view().fileByPath.get(BFS_NOTE)!.note).toBe(false)
    expect(s().index.files[LECTURE]).toBeUndefined()
  })

  it('says so when a file disappears because Demo mode is on, and Undo brings it back', () => {
    setDemo(true, store)
    expect(markFiles([BFS_NOTE], 'private', true, store)).toBe(1)
    expect(view().fileByPath.has(BFS_NOTE)).toBe(false)
    expect(view().hiddenCount).toBe(2)
    expect(lastToast()).toMatchObject({
      message: '1 file marked private. Hidden while Demo mode is on.',
      action: 'undo',
    })
    s().undo()
    expect(view().fileByPath.has(BFS_NOTE)).toBe(true)
  })

  it('has the right words for every case', () => {
    expect(PRIVACY_TOAST.marked('private', true, 3, false)).toBe('3 files marked private.')
    expect(PRIVACY_TOAST.marked('private', false, 1, false)).toBe('1 file no longer private.')
    expect(PRIVACY_TOAST.marked('note', true, 1, false)).toBe('1 file marked as personal note.')
    expect(PRIVACY_TOAST.marked('note', false, 2, false)).toBe('2 files no longer marked as personal notes.')
    expect(PRIVACY_TOAST.demoOn(3, 4)).toBe(
      'Demo mode is on. 3 private files hidden, 4 note previews blurred.',
    )
    expect(PRIVACY_TOAST.demoOn(0, 0)).toBe('Demo mode is on. Nothing is marked private yet.')
  })
})
