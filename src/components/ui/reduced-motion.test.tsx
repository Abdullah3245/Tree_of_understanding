// Plan 60 §3 reduced motion: with the OS asking for less motion, every animation is an instant change (or an opacity
// fade of 120 ms or less). Motion reads the media query once per module graph, so this file switches it ON before the
// first render; ReducedMotionPolicy.test.tsx is the same set of checks with motion allowed.
import { useContext } from 'react'
import { act, render, screen } from '@testing-library/react'
import { MotionConfig, MotionConfigContext } from 'motion/react'
import { ReducedMotionPolicy } from '@/app/ReducedMotionPolicy'
import { AnimatedNumber } from '@/components/ui/animated-number'
import { ConceptNodeShape } from '@/components/ui/concept-node'
import { DottedBackdrop } from '@/components/ui/dotted-backdrop'
import { ProofLine } from '@/components/ui/proof-line'
import { RevealText } from '@/components/ui/reveal-text'
import { prefersReducedMotion } from '@/lib/motion'

// Motion asks "(prefers-reduced-motion)", our own helper "(prefers-reduced-motion: reduce)": both match.
const REDUCE = /^\(prefers-reduced-motion(: reduce)?\)$/
window.matchMedia = ((query: string) => ({
  matches: REDUCE.test(query),
  media: query,
  onchange: null,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
  dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia

function AppMotion({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <ReducedMotionPolicy>{children}</ReducedMotionPolicy>
    </MotionConfig>
  )
}

function ConfigProbe() {
  const config = useContext(MotionConfigContext)
  return <output data-skip={String(!!config.skipAnimations)} data-reduced={config.reducedMotion} />
}

const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))

describe('reduced motion (prefers-reduced-motion: reduce)', () => {
  it('is what the test environment reports', () => {
    expect(prefersReducedMotion()).toBe(true)
  })

  it('skips every Motion animation app-wide and keeps reducedMotion="user"', () => {
    const { container } = render(
      <AppMotion>
        <ConfigProbe />
      </AppMotion>,
    )
    const probe = container.querySelector('output')!
    expect(probe).toHaveAttribute('data-skip', 'true')
    expect(probe).toHaveAttribute('data-reduced', 'user')
  })

  it('RevealText is plain text from the first frame (no word-by-word copy)', () => {
    const { container } = render(<RevealText text="Make room for understanding." />)
    const heading = screen.getByRole('heading', { level: 1, name: 'Make room for understanding.' })
    expect(heading).toHaveAttribute('data-reveal', 'static')
    expect(heading).toHaveTextContent('Make room for understanding.')
    expect(container.querySelector('[aria-hidden="true"]')).toBeNull()
  })

  it('ProofLine shows its phrase already marked, without the blur sweep', () => {
    const { container } = render(
      <ProofLine text="Linking adds a connection, never a copy." highlight="never a copy." />,
    )
    expect(container.querySelector('[data-proof="static"]')).not.toBeNull()
    expect(container.querySelector('mark')).toHaveTextContent('never a copy.')
  })

  it('DottedBackdrop stays still even when asked to animate', () => {
    const { container } = render(<DottedBackdrop />)
    expect(container.firstElementChild).toHaveAttribute('data-backdrop', 'static')
    expect(container.querySelector('canvas')).toBeNull()
  })

  it('AnimatedNumber swaps the value at once (no 160 ms roll)', async () => {
    const { container, rerender } = render(
      <AppMotion>
        <AnimatedNumber value={3} />
      </AppMotion>,
    )
    rerender(
      <AppMotion>
        <AnimatedNumber value={4} />
      </AppMotion>,
    )
    await wait(40)
    const root = container.querySelector('[data-slot="animated-number"]')!
    expect(root).toHaveTextContent(/^4$/)
    expect(root.children).toHaveLength(1)
  })

  it('the concept node keeps its CSS-only motion classes, which the base stylesheet turns off', () => {
    // jsdom does not apply media queries; the guarantee is the @media (prefers-reduced-motion) rule in index.css and
    // map.css. This pins the hooks those rules act on, so a renamed class cannot slip past them.
    const { container } = render(
      <svg>
        <ConceptNodeShape title="BFS" fileCount={2} width={160} state="selected" />
        <ConceptNodeShape title="Dijkstra" fileCount={1} width={160} state="target" />
      </svg>,
    )
    expect(container.querySelector('.animate-halo-in')).not.toBeNull()
    expect(container.querySelector('[data-node-badge].animate-badge-in')).not.toBeNull()
  })
})
