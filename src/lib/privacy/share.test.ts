import type { ConceptMap } from '@/lib/model/types'
import { copyShareLink, readShareLink, shareSummary, shareUrl } from '@/lib/privacy/share'
import { createAppStore } from '@/lib/store'
import { starter } from '@/test/fixtures'

describe('share a map by link (hard-coded: settings are saved, nothing is sent)', () => {
  it('builds a link that keeps the map and the token in the fragment', () => {
    const url = shareUrl('m_algorithms', 'k3x9q2mfp0aa', { origin: 'https://example.org', pathname: '/tou/' })
    expect(url).toBe('https://example.org/tou/#/map/m_algorithms?share=k3x9q2mfp0aa')
    expect(new URL(url).search).toBe('') // nothing before the #: a server would never see the map or the token
    expect(shareUrl('m a/b', 't&1', { origin: 'http://localhost:5173', pathname: '/' })).toBe(
      'http://localhost:5173/#/map/m%20a%2Fb?share=t%261',
    )
  })

  it('saves the settings in the document, creates the token once, and is undoable', () => {
    const store = createAppStore()
    store.getState().loadIndex(starter())
    const share = () => store.getState().index.maps.find((m) => m.id === 'm_algorithms')!.share
    expect(shareSummary(share())).toBe('Not shared')
    store.getState().setMapShare('m_algorithms', { enabled: true, audience: 'link', canEdit: false })
    const token = share()!.token
    expect(token).toMatch(/^[0-9a-z]{12}$/)
    expect(shareSummary(share())).toBe('Anyone with the link · can view')
    store.getState().setMapShare('m_algorithms', { audience: 'class', canEdit: true })
    expect(share()).toMatchObject({ enabled: true, audience: 'class', canEdit: true, token })
    expect(shareSummary(share())).toBe('My class · can edit')
    expect(store.getState().toasts).toEqual([]) // silent
    store.getState().undo()
    expect(share()).toBeUndefined()
  })

  it('reads a share link honestly: it only opens a map that is already in this browser', () => {
    const map = (share?: ConceptMap['share']): ConceptMap => ({
      id: 'm1',
      name: 'Algorithms',
      description: '',
      icon: 'Network',
      share,
    })
    const on = { enabled: true, audience: 'link', canEdit: false, token: 'abc' } as const
    const maps = (m: ConceptMap) => new Map([[m.id, m]])
    expect(readShareLink(maps(map(on)), 'm1', null)).toBe('none')
    expect(readShareLink(maps(map(on)), 'm1', 'abc')).toBe('ok')
    expect(readShareLink(maps(map(on)), 'm1', 'old')).toBe('stale')
    expect(readShareLink(maps(map({ ...on, enabled: false })), 'm1', 'abc')).toBe('off')
    expect(readShareLink(maps(map()), 'm1', 'abc')).toBe('off')
    expect(readShareLink(maps(map(on)), 'm_elsewhere', 'abc')).toBe('not-here')
    expect(readShareLink(maps(map(on)), undefined, 'abc')).toBe('not-here')
  })

  it('copies the link, and reports a refusal instead of throwing', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    expect(await copyShareLink('http://x/#/map/m1?share=abc', { writeText })).toBe(true)
    expect(writeText).toHaveBeenCalledWith('http://x/#/map/m1?share=abc')
    expect(
      await copyShareLink('u', {
        writeText: vi.fn().mockRejectedValue(new DOMException('no', 'NotAllowedError')),
      }),
    ).toBe(false)
    expect(await copyShareLink('u', undefined)).toBe(false)
  })
})
