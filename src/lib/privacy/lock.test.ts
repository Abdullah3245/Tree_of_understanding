import { DEFAULT_PREFERENCES, type Preferences } from '@/lib/model/types'
import {
  ERASE_KEY,
  LOCKED_HASH,
  RETURN_KEY,
  THROTTLE_KEY,
  UNLOCKED_KEY,
  applyStartupLock,
  changePasscode,
  checkPasscode,
  eraseIfRequested,
  getThrottle,
  lockNow,
  removePasscode,
  requestLocalReset,
  resetLockForTests,
  setPasscode,
  startLockWatch,
  unlock,
  type LockDeps,
} from '@/lib/privacy/lock'
import { DB_NAME, getDb, resetDbForTests } from '@/lib/persist/db'
import { createAppStore } from '@/lib/store'

function memoryStorage(seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed))
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}
/** One "tab": a store, a clock, the tab's sessionStorage and the origin's localStorage. */
function tab(over: Partial<LockDeps> & { prefs?: Partial<Preferences> } = {}) {
  const store = createAppStore()
  store.getState().setPrefs({ ...DEFAULT_PREFERENCES, ...over.prefs })
  let time = 1_800_000_000_000
  const session = memoryStorage()
  const local = memoryStorage()
  const deps: LockDeps = {
    store,
    now: () => time,
    session,
    local,
    iterations: 1000,
    navigationType: () => 'reload',
    ...over,
  }
  return {
    store,
    deps,
    session: (deps.session ?? session) as ReturnType<typeof memoryStorage>,
    local: (deps.local ?? local) as ReturnType<typeof memoryStorage>,
    prefs: () => store.getState().prefs,
    advance: (ms: number) => void (time += ms),
    now: () => time,
  }
}

beforeEach(() => {
  resetLockForTests()
  window.location.hash = ''
})

describe('passcode management', () => {
  it('sets a first passcode as a salted hash and keeps the tab unlocked', async () => {
    const t = tab()
    expect(await setPasscode('4821', t.deps)).toBe(true)
    const { passcode, locked } = t.prefs()
    expect(passcode).toMatchObject({ algo: 'PBKDF2-SHA-256', iterations: 1000 })
    expect(JSON.stringify(t.prefs())).not.toContain('4821')
    expect(locked).toBe(false)
    expect(t.session.getItem(UNLOCKED_KEY)).toBe(String(t.now()))
    expect(await setPasscode('0000', t.deps)).toBe(false) // one exists already: change it instead
    expect(t.prefs().passcode).toBe(passcode)
  })

  it('changes the passcode only with the current one', async () => {
    const t = tab()
    await setPasscode('4821', t.deps)
    const first = t.prefs().passcode
    expect(await changePasscode('1111', '7777', t.deps)).toMatchObject({
      ok: false,
      reason: 'wrong',
      attemptsLeft: 4,
    })
    expect(t.prefs().passcode).toBe(first)
    await expect(changePasscode('4821', '77', t.deps)).rejects.toThrow('exactly 4 digits')
    expect(getThrottle(t.deps).failures).toBe(1) // the typo above cost nothing
    expect(await changePasscode('4821', '7777', t.deps)).toEqual({ ok: true })
    expect(t.prefs().passcode).not.toBe(first)
    expect(await unlock('4821', t.deps)).toMatchObject({ ok: false, reason: 'wrong' })
    expect(await unlock('7777', t.deps)).toEqual({ ok: true })
  })

  it('removes the passcode only with the current one, and unlocks', async () => {
    const t = tab()
    await setPasscode('4821', t.deps)
    expect(await removePasscode('0000', t.deps)).toMatchObject({ ok: false, reason: 'wrong' })
    expect(t.prefs().passcode).not.toBeNull()
    expect(await removePasscode('4821', t.deps)).toEqual({ ok: true })
    expect(t.prefs()).toMatchObject({ passcode: null, locked: false })
    expect(lockNow(t.deps, false)).toBe(false) // nothing to lock with
    expect(await checkPasscode('4821', t.deps)).toMatchObject({ ok: false, reason: 'none' })
  })
})

describe('lock and unlock', () => {
  it('locks on demand, hides the route, and restores it after the right passcode', async () => {
    const t = tab()
    expect(lockNow(t.deps, false)).toBe(false) // no passcode yet
    await setPasscode('4821', t.deps)
    window.location.hash = '#/map/m_algorithms?file=Algorithms%2FNotes%2FBFS%20notes.md'
    expect(lockNow(t.deps, false)).toBe(true)
    expect(t.prefs().locked).toBe(true)
    expect(window.location.hash).toBe(LOCKED_HASH)
    expect(t.session.getItem(UNLOCKED_KEY)).toBeNull()
    expect(t.session.getItem(RETURN_KEY)).toContain('BFS%20notes.md')

    expect(await unlock('0000', t.deps)).toMatchObject({ ok: false, reason: 'wrong', attemptsLeft: 4 })
    expect(t.prefs().locked).toBe(true)
    expect(window.location.hash).toBe(LOCKED_HASH)

    expect(await unlock('4821', t.deps)).toEqual({ ok: true })
    expect(t.prefs().locked).toBe(false)
    expect(window.location.hash).toBe('#/map/m_algorithms?file=Algorithms%2FNotes%2FBFS%20notes.md')
    expect(t.session.getItem(RETURN_KEY)).toBeNull()
    expect(getThrottle(t.deps)).toEqual({ failures: 0, retryAt: 0 })
  })

  it('throttles guesses: 5 tries, then 30 s, then twice as long each time', async () => {
    const t = tab()
    await setPasscode('4821', t.deps)
    lockNow(t.deps, false)
    for (const leftAfter of [4, 3, 2, 1])
      expect(await unlock('0000', t.deps)).toEqual({
        ok: false,
        reason: 'wrong',
        retryAt: 0,
        attemptsLeft: leftAfter,
      })
    expect(await unlock('0000', t.deps)).toEqual({
      ok: false,
      reason: 'wrong',
      retryAt: t.now() + 30_000,
      attemptsLeft: 0,
    })
    // during the wait even the right passcode is refused, and refusals are not counted
    expect(await unlock('4821', t.deps)).toMatchObject({
      ok: false,
      reason: 'wait',
      retryAt: t.now() + 30_000,
    })
    expect(getThrottle(t.deps).failures).toBe(5)
    expect(t.prefs().locked).toBe(true)
    t.advance(29_999)
    expect(await unlock('4821', t.deps)).toMatchObject({ reason: 'wait' })
    t.advance(1)
    expect(await unlock('0000', t.deps)).toMatchObject({ reason: 'wrong', retryAt: t.now() + 60_000 })
    t.advance(60_000)
    expect(await unlock('0000', t.deps)).toMatchObject({ reason: 'wrong', retryAt: t.now() + 120_000 })
    t.advance(120_000)
    expect(await unlock('4821', t.deps)).toEqual({ ok: true })
    expect(t.local.getItem(THROTTLE_KEY)).toBeNull()
  })

  it('counts the attempt before comparing, and refuses a second check while one is running', async () => {
    const t = tab()
    await setPasscode('4821', t.deps)
    const first = checkPasscode('0000', t.deps)
    expect(JSON.parse(t.local.getItem(THROTTLE_KEY)!)).toEqual({ failures: 1, retryAt: 0 }) // already written
    expect(await checkPasscode('4821', t.deps)).toMatchObject({ ok: false, reason: 'busy' })
    expect(await first).toMatchObject({ ok: false, reason: 'wrong' })
    expect(getThrottle(t.deps).failures).toBe(1)
  })

  it('shares the throttle between tabs and keeps it across a reload', async () => {
    const a = tab()
    await setPasscode('4821', a.deps)
    for (let i = 0; i < 5; i++) await unlock('0000', a.deps)
    // a second tab (or the same tab after a reload): fresh store, same localStorage, same clock
    const b = tab({ local: a.local, now: a.deps.now, prefs: a.prefs() })
    expect(getThrottle(b.deps).failures).toBe(5)
    expect(await unlock('4821', b.deps)).toMatchObject({ ok: false, reason: 'wait' })
  })

  it('falls back to memory when storage is blocked', async () => {
    const t = tab({ session: null, local: null })
    await setPasscode('4821', t.deps)
    expect(lockNow(t.deps, false)).toBe(true)
    expect(await unlock('0000', t.deps)).toMatchObject({ reason: 'wrong', attemptsLeft: 4 })
    expect(getThrottle(t.deps).failures).toBe(1)
    expect(await unlock('4821', t.deps)).toEqual({ ok: true })
  })
})

describe('lock on start', () => {
  const withPasscode = async (over: Parameters<typeof tab>[0] = {}) => {
    const t = tab(over)
    await setPasscode('4821', t.deps)
    return t
  }
  it('does nothing without a passcode, and clears a lock that could never be opened', () => {
    const t = tab({ prefs: { locked: true } })
    applyStartupLock(t.deps)
    expect(t.prefs().locked).toBe(false)
  })
  it('stays unlocked across a reload of the same tab', async () => {
    const t = await withPasscode()
    applyStartupLock(t.deps)
    expect(t.prefs().locked).toBe(false)
  })
  it('locks a new tab, a typed address, a restored session, and a reload of a locked tab', async () => {
    const fresh = await withPasscode()
    fresh.session.removeItem(UNLOCKED_KEY) // a new tab has no marker
    applyStartupLock(fresh.deps)
    expect(fresh.prefs().locked).toBe(true)

    for (const type of ['navigate', 'back_forward', 'prerender']) {
      const t = await withPasscode({ navigationType: () => type })
      window.location.hash = '#/library/recent'
      applyStartupLock(t.deps)
      expect(t.prefs().locked).toBe(true)
      expect(window.location.hash).toBe(LOCKED_HASH)
      expect(t.session.getItem(RETURN_KEY)).toBe('#/library/recent')
      expect(t.session.getItem(UNLOCKED_KEY)).toBeNull()
    }

    const locked = await withPasscode()
    lockNow(locked.deps, false)
    applyStartupLock(locked.deps)
    expect(locked.prefs().locked).toBe(true)
  })
  it('locks a reload that comes after the idle limit, unless the limit is "never"', async () => {
    const t = await withPasscode() // autoLockMinutes 5
    t.advance(5 * 60_000)
    applyStartupLock(t.deps)
    expect(t.prefs().locked).toBe(true)

    const never = await withPasscode({ prefs: { autoLockMinutes: 0 } })
    never.advance(24 * 3_600_000)
    applyStartupLock(never.deps)
    expect(never.prefs().locked).toBe(false)
  })
})

describe('lock after idle time', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())
  const idleTab = async (prefs: Partial<Preferences> = {}) => {
    const store = createAppStore()
    store.getState().setPrefs({ ...DEFAULT_PREFERENCES, ...prefs })
    const session = memoryStorage()
    const deps: LockDeps = { store, session, local: memoryStorage(), iterations: 1000 } // real Date.now → fake timers
    vi.useRealTimers()
    await setPasscode('4821', deps)
    vi.useFakeTimers()
    return { store, deps, session, locked: () => store.getState().prefs.locked }
  }

  it('locks after 5 minutes without input; any input starts the count again', async () => {
    const t = await idleTab()
    const stop = startLockWatch(t.deps)
    vi.advanceTimersByTime(4 * 60_000)
    window.dispatchEvent(new Event('pointermove'))
    vi.advanceTimersByTime(4 * 60_000)
    expect(t.locked()).toBe(false)
    vi.advanceTimersByTime(60_000)
    expect(t.locked()).toBe(true)
    expect(t.session.getItem(UNLOCKED_KEY)).toBeNull()
    stop()
  })

  it('follows the setting, including "never"', async () => {
    const t = await idleTab({ autoLockMinutes: 0 })
    const stop = startLockWatch(t.deps)
    vi.advanceTimersByTime(6 * 3_600_000)
    expect(t.locked()).toBe(false)
    window.dispatchEvent(new Event('pointerdown')) // the click that changes the setting
    t.store.getState().setPrefs({ autoLockMinutes: 1 }) // re-arms through the store subscription
    vi.advanceTimersByTime(59_000)
    expect(t.locked()).toBe(false)
    vi.advanceTimersByTime(1_000)
    expect(t.locked()).toBe(true)
    stop()
  })

  it('locks when the laptop wakes up, even though no timer ran while it slept', async () => {
    const t = await idleTab({ autoLockMinutes: 15 })
    const stop = startLockWatch(t.deps)
    vi.setSystemTime(Date.now() + 2 * 3_600_000) // the clock moved, the timers did not
    expect(t.locked()).toBe(false)
    window.dispatchEvent(new Event('focus'))
    expect(t.locked()).toBe(true)
    stop()
  })

  it('does nothing without a passcode and stops when asked', async () => {
    const store = createAppStore()
    const deps: LockDeps = { store, session: memoryStorage(), local: memoryStorage() }
    const stop = startLockWatch(deps)
    vi.advanceTimersByTime(3_600_000)
    expect(store.getState().prefs.locked).toBe(false)
    stop()

    const t = await idleTab({ autoLockMinutes: 1 })
    startLockWatch(t.deps)()
    vi.advanceTimersByTime(3_600_000)
    expect(t.locked()).toBe(false)
  })

  it('obeys "lock" from another tab', async () => {
    const t = await idleTab()
    const stop = startLockWatch(t.deps)
    vi.useRealTimers()
    const other = tab({ prefs: t.store.getState().prefs })
    expect(lockNow(other.deps)).toBe(true) // broadcasts
    await vi.waitFor(() => expect(t.locked()).toBe(true))
    stop()
  })
})

describe('erase this browser’s copy', () => {
  it('deletes the database at the next start, and only when asked', async () => {
    resetDbForTests()
    await (await getDb()).put('kv', { ...DEFAULT_PREFERENCES, studentName: 'Somebody' }, 'prefs')
    expect(await eraseIfRequested()).toBe(false)
    expect((await indexedDB.databases()).map((d) => d.name)).toContain(DB_NAME)

    window.localStorage.setItem(THROTTLE_KEY, JSON.stringify({ failures: 7, retryAt: 1 }))
    window.sessionStorage.setItem(UNLOCKED_KEY, '1')
    const reload = vi.fn()
    requestLocalReset(reload)
    expect(reload).toHaveBeenCalledOnce()
    expect(window.sessionStorage.getItem(ERASE_KEY)).toBe('1')
    expect(window.sessionStorage.getItem(UNLOCKED_KEY)).toBeNull()

    expect(await eraseIfRequested()).toBe(true) // the open connection closes itself (db.ts `blocking`)
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain(DB_NAME)
    expect(window.sessionStorage.getItem(ERASE_KEY)).toBeNull()
    expect(window.localStorage.getItem(THROTTLE_KEY)).toBeNull()
    resetDbForTests()
    expect(await (await getDb()).get('kv', 'prefs')).toBeUndefined()
  })
})
