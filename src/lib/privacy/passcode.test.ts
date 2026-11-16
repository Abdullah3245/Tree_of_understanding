import {
  LOCKOUT_MAX_MS,
  MAX_TRIES,
  PASSCODE_ITERATIONS,
  hashPasscode,
  isPasscodeSupported,
  isValidPasscode,
  lockoutMs,
  verifyPasscode,
} from '@/lib/privacy/passcode'

const FAST = { iterations: 1000 }
const bytes = (base64: string) => atob(base64).length

describe('passcode', () => {
  it('accepts exactly four ASCII digits', () => {
    for (const ok of ['0000', '1234', '9999', '0731']) expect(isValidPasscode(ok)).toBe(true)
    for (const bad of ['', '123', '12345', '12a4', ' 1234', '1234 ', '12.4', '１２３４', '-123'])
      expect(isValidPasscode(bad)).toBe(false)
  })

  it('stores algorithm, iterations, a 16-byte salt and a 32-byte hash, and nothing else', async () => {
    expect(isPasscodeSupported()).toBe(true)
    const started = performance.now()
    const record = await hashPasscode('0731') // production parameters
    expect(performance.now() - started).toBeLessThan(3000)
    expect(Object.keys(record).sort()).toEqual(['algo', 'hash', 'iterations', 'salt'])
    expect(record.algo).toBe('PBKDF2-SHA-256')
    expect(record.iterations).toBe(PASSCODE_ITERATIONS)
    expect(PASSCODE_ITERATIONS).toBe(600_000)
    expect(bytes(record.salt)).toBe(16)
    expect(bytes(record.hash)).toBe(32)
    expect(JSON.stringify(record)).not.toContain('0731')
    expect(await verifyPasscode('0731', record)).toBe(true)
    expect(await verifyPasscode('0732', record)).toBe(false)
  })

  it('matches a known PBKDF2-HMAC-SHA-256 answer', async () => {
    const salt = Uint8Array.from({ length: 16 }, (_, i) => i)
    const record = await hashPasscode('1234', { iterations: 1000, salt })
    expect(record.salt).toBe('AAECAwQFBgcICQoLDA0ODw==')
    expect(record.hash).toBe('IkDqKiJ1SjxGEDVu+OTXrPJa8qw9LRGGbel6i3gSxSw=') // node:crypto pbkdf2Sync('1234', salt, 1000, 32, 'sha256')
  })

  it('salts every record: the same digits never hash to the same value twice', async () => {
    const [a, b] = await Promise.all([hashPasscode('1234', FAST), hashPasscode('1234', FAST)])
    expect(a.salt).not.toBe(b.salt)
    expect(a.hash).not.toBe(b.hash)
    expect(await verifyPasscode('1234', a)).toBe(true)
    expect(await verifyPasscode('1234', b)).toBe(true)
  })

  it('rejects anything that is not four digits when hashing', async () => {
    await expect(hashPasscode('12345', FAST)).rejects.toThrow('exactly 4 digits')
    await expect(hashPasscode('abcd', FAST)).rejects.toThrow()
  })

  it('never throws while verifying: bad input and bad records are simply false', async () => {
    const good = await hashPasscode('4821', FAST)
    expect(await verifyPasscode('4821', null)).toBe(false)
    expect(await verifyPasscode('4821', undefined)).toBe(false)
    expect(await verifyPasscode('48210', good)).toBe(false)
    expect(await verifyPasscode('', good)).toBe(false)
    expect(await verifyPasscode('4821', { ...good, algo: 'MD5' as 'PBKDF2-SHA-256' })).toBe(false)
    expect(await verifyPasscode('4821', { ...good, salt: '%%%not base64%%%' })).toBe(false)
    expect(await verifyPasscode('4821', { ...good, hash: good.hash.slice(0, 20) })).toBe(false)
    expect(await verifyPasscode('4821', { ...good, iterations: 0 })).toBe(false)
    expect(await verifyPasscode('4821', { ...good, iterations: 999 })).toBe(false)
  })

  it('makes guessing slower and slower', () => {
    expect(MAX_TRIES).toBe(5)
    expect([1, 2, 3, 4].map(lockoutMs)).toEqual([0, 0, 0, 0])
    expect([5, 6, 7, 8, 9].map(lockoutMs)).toEqual([30_000, 60_000, 120_000, 240_000, 480_000])
    expect(lockoutMs(10)).toBe(LOCKOUT_MAX_MS)
    expect(lockoutMs(500)).toBe(15 * 60_000)
  })
})
