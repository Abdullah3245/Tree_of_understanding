import { cn } from '@/lib/utils'

describe('cn', () => {
  it('resolves conflicts on our token names', () => {
    expect(cn('text-navy', 'text-display')).toBe('text-navy text-display') // size and colour are different groups
    expect(cn('text-sm', 'text-base')).toBe('text-base')
    expect(cn('shadow-xs', 'shadow-md')).toBe('shadow-md')
    expect(cn('bg-mist-100', 'bg-accent')).toBe('bg-accent')
    expect(cn('px-2', false, undefined, 'px-3')).toBe('px-3')
  })
})
