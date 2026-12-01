import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_PREFERENCES, EMPTY_LOCAL } from '@/lib/model/types'
import { parseTou, serializeIndex } from '@/lib/model/validate'
import {
  FILE_THROTTLE_KEY,
  checkFilePassword,
  forgetFileLock,
  getFileLockThrottle,
  lockFile,
  relockAllFiles,
  relockFile,
  removeFileLock,
  resetFileLockForTests,
  unlockFile,
} from '@/lib/privacy/fileLock'
import { isFileContentLocked } from '@/lib/privacy/demo'
import {
  FILE_PASSWORD_MIN,
  LOCKOUT_BASE_MS,
  PASSCODE_ITERATIONS,
  hashFilePassword,
  hashPasscode,
  isValidFilePassword,
  verifyFilePassword,
} from '@/lib/privacy/passcode'
import { createAppStore, type AppState } from '@/lib/store'
import { selectView } from '@/lib/store/view'
import { T0, scanFiles, starter } from '@/test/fixtures'

const BFS_NOTE = 'Algorithms/Notes/BFS_shortest_paths.pdf'
const FAST = { iterations: 1000 }
const bytes = (base64: string) => atob(base64).length

class MemoryStorage {
  data = new Map<string, string>()
  getItem = (k: string) => this.data.get(k) ?? null
  setItem = (k: string, v: string) => void this.data.set(k, v)
  removeItem = (k: string) => void this.data.delete(k)
}

describe('file password hashing', () => {
  it('accepts any characters, at least 4 of them (counted as characters, not bytes)', () => {
    expect(FILE_PASSWORD_MIN).toBe(4)
    for (const ok of ['abcd', '1234', 'pa ss', 'ñandú', '🔑🔑🔑🔑', 'correct horse battery staple'])
      expect(isValidFilePassword(ok)).toBe(true)
    for (const bad of ['', 'abc', '🔑🔑🔑', 'x'.repeat(257)]) expect(isValidFilePassword(bad)).toBe(false)
  })

  it('stores v, iterations, a 16-byte salt and a 32-byte hash, never the password', async () => {
    const lock = await hashFilePassword('tulip-42') // production parameters
    expect(Object.keys(lock).sort()).toEqual(['hash', 'iterations', 'salt', 'v'])
    expect(lock.v).toBe(1)
    expect(lock.iterations).toBe(PASSCODE_ITERATIONS)
    expect(bytes(lock.salt)).toBe(16)
    expect(bytes(lock.hash)).toBe(32)
    expect(JSON.stringify(lock)).not.toContain('tulip')
    expect(await verifyFilePassword('tulip-42', lock)).toBe(true)
    expect(await verifyFilePassword('tulip-43', lock)).toBe(false)
  })

  it('salts every hash and agrees with the passcode primitive for the same input', async () => {
    const a = await hashFilePassword('same words', FAST)
    const b = await hashFilePassword('same words', FAST)
    expect(a.salt).not.toBe(b.salt)
    expect(a.hash).not.toBe(b.hash)
    const salt = Uint8Array.from({ length: 16 }, (_, i) => i)
    const file = await hashFilePassword('1234', { iterations: 1000, salt })
    const code = await hashPasscode('1234', { iterations: 1000, salt })
    expect(file.hash).toBe(code.hash) // one PBKDF2-SHA-256 primitive behind both
  })

  it('compares in Unicode NFC and never throws on bad input', async () => {
    const lock = await hashFilePassword('café', FAST)
    expect(await verifyFilePassword('café', lock)).toBe(true) // decomposed é
    expect(await verifyFilePassword('café', null)).toBe(false)
    expect(await verifyFilePassword('café', { ...lock, hash: '%%%' })).toBe(false)
    expect(await verifyFilePassword('café', { ...lock, iterations: 0 })).toBe(false)
    expect(await verifyFilePassword('abc', lock)).toBe(false)
    await expect(hashFilePassword('abc', FAST)).rejects.toThrow()
  })
})

describe('the .tou index keeps a valid lock and drops a broken one', () => {
  it('round-trips a lock through parse and serialise', async () => {
    const lock = await hashFilePassword('tulip-42', FAST)
    const index = starter()
    index.files[BFS_NOTE] = { ...index.files[BFS_NOTE]!, lock }
    const text = serializeIndex(index)
    expect(text).not.toContain('tulip')
    const parsed = parseTou(text)
    expect(parsed.ok && parsed.index.files[BFS_NOTE]!.lock).toEqual(lock)
    expect(parsed.ok && parsed.repairs).toEqual([])
  })

  it('keeps a record that carries only a lock', async () => {
    const lock = await hashFilePassword('tulip-42', FAST)
    const index = starter()
    index.files['Inbox/HW3_solutions.pdf'] = { size: 4000, modified: T0, links: [], lock }
    const parsed = parseTou(serializeIndex(index))
    expect(parsed.ok && parsed.index.files['Inbox/HW3_solutions.pdf']?.lock).toEqual(lock)
  })

  it('drops malformed locks and reports them, keeping the rest of the record', async () => {
    const good = await hashFilePassword('tulip-42', FAST)
    const bad = [
      { ...good, v: 2 },
      { ...good, iterations: 0 },
      { ...good, iterations: 1.5 },
      { ...good, iterations: 50_000_000 }, // would freeze the tab
      { ...good, hash: 'not base64!' },
      { ...good, hash: btoa('short') },
      { ...good, salt: '' },
      'tulip-42', // a plain password must never be trusted
      null,
    ]
    for (const lock of bad) {
      const doc = JSON.parse(serializeIndex(starter())) as { files: Record<string, unknown> }
      doc.files[BFS_NOTE] = { ...(doc.files[BFS_NOTE] as object), lock }
      const parsed = parseTou(JSON.stringify(doc))
      if (!parsed.ok) throw new Error('parse failed')
      expect(parsed.index.files[BFS_NOTE]!.lock).toBeUndefined()
      expect(parsed.index.files[BFS_NOTE]!.links.length).toBeGreaterThan(0)
      expect(parsed.repairs).toContain(`dropped invalid lock of ${BFS_NOTE}`)
    }
  })

  it('drops unknown keys inside a lock', async () => {
    const good = await hashFilePassword('tulip-42', FAST)
    const doc = JSON.parse(serializeIndex(starter())) as { files: Record<string, unknown> }
    doc.files[BFS_NOTE] = { ...(doc.files[BFS_NOTE] as object), lock: { ...good, password: 'tulip-42' } }
    const parsed = parseTou(JSON.stringify(doc))
    expect(parsed.ok && parsed.index.files[BFS_NOTE]!.lock).toEqual(good)
    expect(parsed.ok && serializeIndex(parsed.index)).not.toContain('tulip')
  })
})

describe('locking, unlocking and removing a lock (store)', () => {
  let store: ReturnType<typeof createAppStore>
  let local: MemoryStorage
  let clock: number
  const s = (): AppState => store.getState()
  const deps = () => ({ store, local, now: () => clock, iterations: 1000 })
  const entry = () => selectView(s()).fileByPath.get(BFS_NOTE)!

  beforeEach(() => {
    resetFileLockForTests()
    store = createAppStore()
    local = new MemoryStorage()
    clock = T0
    s().hydrate({
      source: { id: 'sample', kind: 'sample', name: 'Sample workspace' },
      index: starter(),
      scan: { files: scanFiles(), scannedAt: T0, durationMs: 3, truncated: false },
      local: EMPTY_LOCAL,
      prefs: DEFAULT_PREFERENCES,
      connection: 'connected',
    })
  })

  it('locks a file as one undo step and shows it as locked', async () => {
    expect(entry()).toMatchObject({ hasLock: false, locked: false })
    expect(await lockFile(BFS_NOTE, 'tulip-42', deps())).toBe(true)
    expect(s().index.files[BFS_NOTE]!.lock).toMatchObject({ v: 1, iterations: 1000 })
    expect(entry()).toMatchObject({ hasLock: true, locked: true })
    expect(isFileContentLocked(s(), BFS_NOTE)).toBe(true)
    expect(s().past.at(-1)!.label).toBe('Lock file')
    expect(s().toasts.at(-1)).toMatchObject({
      action: 'undo',
      message: 'Locked BFS_shortest_paths.pdf. The file on your computer is not changed.',
    })
    expect(JSON.stringify(s().index)).not.toContain('tulip')
    s().undo()
    expect(s().index.files[BFS_NOTE]!.lock).toBeUndefined()
    expect(entry().locked).toBe(false)
    s().redo()
    expect(entry().locked).toBe(true)
  })

  it('refuses a short password before hashing and does not lock a file twice', async () => {
    await expect(lockFile(BFS_NOTE, 'abc', deps())).rejects.toThrow()
    expect(s().index.files[BFS_NOTE]!.lock).toBeUndefined()
    expect(await lockFile(BFS_NOTE, 'tulip-42', deps())).toBe(true)
    const first = s().index.files[BFS_NOTE]!.lock
    expect(await lockFile(BFS_NOTE, 'other-pass', deps())).toBe(false)
    expect(s().index.files[BFS_NOTE]!.lock).toBe(first)
  })

  it('locks a file that had no record yet, and Undo leaves no empty record behind', async () => {
    const path = 'Inbox/HW3_solutions.pdf'
    expect(s().index.files[path]).toBeUndefined()
    await lockFile(path, 'tulip-42', deps())
    expect(s().index.files[path]).toMatchObject({ size: 4000, links: [] })
    s().undo()
    expect(s().index.files[path]).toBeUndefined()
  })

  it('unlocks for this session only: memory, no index change, no history entry', async () => {
    await lockFile(BFS_NOTE, 'tulip-42', deps())
    const index = s().index
    const past = s().past.length
    const rev = s().rev
    expect(await unlockFile(BFS_NOTE, 'tulip-42', deps())).toEqual({ ok: true })
    expect(entry()).toMatchObject({ hasLock: true, locked: false })
    expect(s().index).toBe(index) // nothing to save: the .tou is not touched
    expect(s().rev).toBe(rev)
    expect(s().past.length).toBe(past)
    relockFile(BFS_NOTE, deps())
    expect(entry().locked).toBe(true)
  })

  it('a wrong password is counted before the comparison and throttled like the passcode', async () => {
    await lockFile(BFS_NOTE, 'tulip-42', deps())
    for (let i = 1; i <= 4; i++) {
      const r = await unlockFile(BFS_NOTE, 'wrong-pass', deps())
      expect(r).toMatchObject({ ok: false, reason: 'wrong', attemptsLeft: 5 - i, retryAt: 0 })
    }
    const fifth = await unlockFile(BFS_NOTE, 'wrong-pass', deps())
    expect(fifth).toMatchObject({ ok: false, reason: 'wrong', retryAt: T0 + LOCKOUT_BASE_MS })
    expect(JSON.parse(local.getItem(FILE_THROTTLE_KEY)!)).toEqual({
      failures: 5,
      retryAt: T0 + LOCKOUT_BASE_MS,
    })
    expect(local.getItem(FILE_THROTTLE_KEY)).not.toContain('BFS') // no path in storage
    // even the right password waits
    expect(await unlockFile(BFS_NOTE, 'tulip-42', deps())).toMatchObject({ ok: false, reason: 'wait' })
    expect(entry().locked).toBe(true)
    clock += LOCKOUT_BASE_MS
    expect(await unlockFile(BFS_NOTE, 'tulip-42', deps())).toEqual({ ok: true })
    expect(getFileLockThrottle(deps())).toEqual({ failures: 0, retryAt: 0 })
  })

  it('removing a lock needs its password and is undoable', async () => {
    await lockFile(BFS_NOTE, 'tulip-42', deps())
    expect(await removeFileLock(BFS_NOTE, 'nope-nope', deps())).toMatchObject({ ok: false, reason: 'wrong' })
    expect(s().index.files[BFS_NOTE]!.lock).toBeDefined()
    expect(await removeFileLock(BFS_NOTE, 'tulip-42', deps())).toEqual({ ok: true })
    expect(s().index.files[BFS_NOTE]!.lock).toBeUndefined()
    expect(s().past.at(-1)!.label).toBe('Remove file lock')
    expect(s().toasts.at(-1)!.message).toBe('Lock removed from BFS_shortest_paths.pdf.')
    expect(entry()).toMatchObject({ hasLock: false, locked: false })
    s().undo()
    expect(entry()).toMatchObject({ hasLock: true, locked: true }) // back, and locked again
    expect(await checkFilePassword(BFS_NOTE, 'tulip-42', deps())).toEqual({ ok: true })
  })

  it('"Forgot password?" asks for the workspace passcode when one is set', async () => {
    await lockFile(BFS_NOTE, 'tulip-42', deps())
    s().setPrefs({ passcode: await hashPasscode('2580', FAST) })
    expect(await forgetFileLock(BFS_NOTE, '1111', deps())).toMatchObject({ ok: false, reason: 'wrong' })
    expect(s().index.files[BFS_NOTE]!.lock).toBeDefined()
    expect(await forgetFileLock(BFS_NOTE, '2580', deps())).toEqual({ ok: true })
    expect(s().index.files[BFS_NOTE]!.lock).toBeUndefined()
    s().undo()
    expect(s().index.files[BFS_NOTE]!.lock).toBeDefined()
  })

  it('"Forgot password?" without a workspace passcode removes the lock (the dialog confirms first)', async () => {
    await lockFile(BFS_NOTE, 'tulip-42', deps())
    expect(await forgetFileLock(BFS_NOTE, null, deps())).toEqual({ ok: true })
    expect(s().index.files[BFS_NOTE]!.lock).toBeUndefined()
  })

  it('locking the workspace, switching workspace and "Lock all again" end every session unlock', async () => {
    await lockFile(BFS_NOTE, 'tulip-42', deps())
    await lockFile('Inbox/HW3_solutions.pdf', 'tulip-42', deps())
    const unlockBoth = async () => {
      await unlockFile(BFS_NOTE, 'tulip-42', deps())
      await unlockFile('Inbox/HW3_solutions.pdf', 'tulip-42', deps())
      expect(s().unlockedFiles.size).toBe(2)
    }
    await unlockBoth()
    s().setPrefs({ locked: true }) // ⌘⇧L, idle time or another tab: every path goes through setPrefs
    expect(s().unlockedFiles.size).toBe(0)
    expect(entry().locked).toBe(true)

    s().setPrefs({ locked: false })
    await unlockBoth()
    expect(relockAllFiles(deps())).toBe(2)
    expect(entry().locked).toBe(true)

    await unlockBoth()
    s().hydrate({
      source: { id: 'sample', kind: 'sample', name: 'Sample workspace' },
      index: s().index,
      scan: { files: scanFiles(), scannedAt: T0, durationMs: 3, truncated: false },
      local: EMPTY_LOCAL,
      prefs: DEFAULT_PREFERENCES,
      connection: 'connected',
    })
    expect(s().unlockedFiles.size).toBe(0)
  })

  it('in Demo mode a locked file stays visible as locked unless it is also private', async () => {
    await lockFile(BFS_NOTE, 'tulip-42', deps())
    s().setDemoMode(true)
    expect(entry()).toMatchObject({ locked: true, private: false })
    const hidden = selectView(s()).hiddenCount
    s().setDemoMode(false)
    s().setFilePrivate(BFS_NOTE, true)
    s().setDemoMode(true)
    expect(selectView(s()).fileByPath.has(BFS_NOTE)).toBe(false)
    expect(selectView(s()).hiddenCount).toBe(hidden + 1)
  })

  it('a relinked missing file keeps its lock', async () => {
    await lockFile(BFS_NOTE, 'tulip-42', deps())
    const lock = s().index.files[BFS_NOTE]!.lock
    s().setScan({
      files: scanFiles().filter((f) => f.path !== BFS_NOTE),
      scannedAt: T0,
      durationMs: 1,
      truncated: false,
    })
    s().relinkFile(BFS_NOTE, 'Inbox/HW3_solutions.pdf')
    expect(s().index.files['Inbox/HW3_solutions.pdf']!.lock).toEqual(lock)
  })
})
