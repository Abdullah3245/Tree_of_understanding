import { formatBytes, formatDate, formatRelative, kindLabel } from '@/lib/format'

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime()

describe('formatBytes', () => {
  it('uses decimal units with one decimal from kB up', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(812)).toBe('812 B')
    expect(formatBytes(1600)).toBe('1.6 kB')
    expect(formatBytes(2_400_000)).toBe('2.4 MB')
    expect(formatBytes(999_960)).toBe('1.0 MB')
    expect(formatBytes(1_100_000_000)).toBe('1.1 GB')
    expect(formatBytes(-1)).toBe('—')
    expect(formatBytes(Number.NaN)).toBe('—')
  })
})

describe('formatRelative', () => {
  const now = at(2026, 11, 15, 15, 0)
  it('covers every branch', () => {
    expect(formatRelative(now - 10_000, now)).toBe('just now')
    expect(formatRelative(now + 60_000, now)).toBe('just now')
    expect(formatRelative(now - 5 * 60_000, now)).toBe('5 min ago')
    expect(formatRelative(at(2026, 11, 15, 9, 5), now)).toBe('Today 09:05')
    expect(formatRelative(at(2026, 11, 14, 22, 0), now)).toBe('Yesterday')
    expect(formatRelative(at(2026, 11, 12), now)).toBe('3 days ago')
    expect(formatRelative(at(2026, 11, 3), now)).toBe('Nov 3')
    expect(formatRelative(at(2025, 11, 3), now)).toBe('Nov 3, 2025')
  })
})

describe('formatDate and kindLabel', () => {
  it('prints a full date and every kind label', () => {
    expect(formatDate(at(2026, 11, 3, 14, 20))).toBe('Nov 3, 2026, 14:20')
    expect(kindLabel('pdf')).toBe('PDF')
    expect(kindLabel('markdown')).toBe('Markdown')
    expect(kindLabel('docx')).toBe('Word')
    expect(kindLabel('pptx')).toBe('Slides')
    expect(kindLabel('image')).toBe('Image')
    expect(kindLabel('text')).toBe('Text')
    expect(kindLabel('other')).toBe('File')
  })
})
