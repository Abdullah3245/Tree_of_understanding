// The motion-allowed half of src/components/ui/reduced-motion.test.tsx: the same components, with the OS setting off
// (the default jsdom matchMedia stub in src/test/setup.ts answers `matches: false`).
import { useContext } from 'react'
import { act, render } from '@testing-library/react'
import { MotionConfig, MotionConfigContext } from 'motion/react'
import { ReducedMotionPolicy } from '@/app/ReducedMotionPolicy'
import { AnimatedNumber } from '@/components/ui/animated-number'
import { ConceptNodeShape } from '@/components/ui/concept-node'
import { RevealText } from '@/components/ui/reveal-text'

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

describe('ReducedMotionPolicy with motion allowed', () => {
  it('lets animations play and keeps reducedMotion="user"', () => {
    const { container } = render(
      <AppMotion>
        <ConfigProbe />
      </AppMotion>,
    )
    const probe = container.querySelector('output')!
    expect(probe).toHaveAttribute('data-skip', 'false')
    expect(probe).toHaveAttribute('data-reduced', 'user')
  })

  it('RevealText plays its word entrance behind one accessible heading', () => {
    const { container } = render(<RevealText text="Start with one idea." as="h2" />)
    expect(container.querySelector('[data-reveal="static"]')).toBeNull()
    expect(container.querySelector('[aria-hidden="true"][data-reveal]')).not.toBeNull()
  })

  it('AnimatedNumber rolls: the old value is still leaving 40 ms after a change', async () => {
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
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 40)))
    const root = container.querySelector('[data-slot="animated-number"]')!
    expect(root.children).toHaveLength(2)
  })

  it('a concept node rolls its count only when the count changes', () => {
    const shape = (n: number) => (
      <svg>
        <ConceptNodeShape title="BFS" fileCount={n} width={160} state="default" />
      </svg>
    )
    const { container, rerender } = render(shape(2))
    expect(container.querySelector('.node-meta')).not.toHaveClass('animate-count-in')
    rerender(shape(3))
    expect(container.querySelector('.node-meta')).toHaveClass('animate-count-in')
    expect(container.querySelector('.node-meta')).toHaveTextContent('3 files')
  })
})
