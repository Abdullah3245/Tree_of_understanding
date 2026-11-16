import { createRef } from 'react'
import { render, screen } from '@testing-library/react'
import { DottedBackdrop } from '@/components/ui/dotted-backdrop'
import { ProofLine } from '@/components/ui/proof-line'
import { RevealText } from '@/components/ui/reveal-text'

// Plan 70 §3 (lab tests) + D29: these pass with or without the local React Bits Pro files.
describe('React Bits wrappers', () => {
  it('RevealText exposes one plain accessible heading', () => {
    render(<RevealText text="Make room for understanding." />)
    expect(
      screen.getByRole('heading', { level: 1, name: 'Make room for understanding.' }),
    ).toBeInTheDocument()
  })

  it('RevealText passes its id through for aria-labelledby', () => {
    render(<RevealText as="h2" id="lock-title" text="Your map is locked." />)
    expect(screen.getByRole('heading', { level: 2, name: 'Your map is locked.' })).toHaveAttribute(
      'id',
      'lock-title',
    )
  })

  it('ProofLine keeps the sentence readable and marks nothing when the phrase is absent', () => {
    const { container } = render(
      <ProofLine text="One file, now in 3 concepts." highlight="No copies created." />,
    )
    expect(container).toHaveTextContent('One file, now in 3 concepts.')
    expect(container.querySelector('mark')).toBeNull()
  })

  it('ProofLine renders the full sentence when the phrase is present', () => {
    const { container } = render(
      <ProofLine text="One file, now in 3 concepts. No copies created." highlight="No copies created." />,
    )
    expect(container).toHaveTextContent('One file, now in 3 concepts. No copies created.')
  })

  it('DottedBackdrop is decorative and static on request', () => {
    const { container } = render(<DottedBackdrop animated={false} />)
    const root = container.firstElementChild!
    expect(root).toHaveAttribute('aria-hidden', 'true')
    expect(root).toHaveAttribute('data-backdrop', 'static')
    expect(container.querySelector('canvas')).toBeNull()
  })

  it('forward their refs to the DOM (React 18 forwardRef)', () => {
    const heading = createRef<HTMLHeadingElement & HTMLParagraphElement>()
    const line = createRef<HTMLSpanElement>()
    const backdrop = createRef<HTMLDivElement>()
    render(
      <>
        <RevealText ref={heading} text="Hello world" />
        <ProofLine ref={line} text="Saved. No copies created." highlight="No copies created." />
        <DottedBackdrop ref={backdrop} animated={false} />
      </>,
    )
    expect(heading.current?.tagName).toBe('H1')
    expect(line.current?.tagName).toBe('SPAN')
    expect(backdrop.current).toHaveAttribute('data-backdrop', 'static')
  })
})
