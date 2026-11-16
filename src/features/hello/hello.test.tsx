import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { HelloStyles, HelloWorld } from '@/features/hello'
import { MATRIX_COMPONENTS, MATRIX_STATES } from '@/features/hello/specimens'

const inRouter = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>)

describe('HelloWorld (R1)', () => {
  it('says hello, names the stack and the server, and links to the styles screen', () => {
    inRouter(<HelloWorld />)
    expect(screen.getByRole('heading', { level: 1, name: 'Hello world' })).toBeInTheDocument()
    expect(screen.getByText(/React 18\.3\.1 · TypeScript · Vite/)).toBeInTheDocument()
    expect(screen.getByTestId('build-mode')).toHaveTextContent('dev server') // MODE is 'test' under Vitest
    expect(screen.getByTestId('viewport')).toHaveTextContent(`${window.innerWidth} × ${window.innerHeight}`)
    expect(screen.getByRole('link', { name: 'Hello styles' })).toHaveAttribute('href', '/styles')
    expect(screen.getByRole('link', { name: 'Open the app' })).toHaveAttribute('href', '/')
  })
})

describe('HelloStyles (R2)', () => {
  it('shows the five swatches with navy and white text and a contrast grade on each', () => {
    const { container } = inRouter(<HelloStyles />)
    const swatches = container.querySelectorAll('[data-swatch]')
    expect([...swatches].map((s) => s.getAttribute('data-swatch'))).toEqual([
      '#5289AD',
      '#ACBCBF',
      '#243C4C',
      '#F4FCFB',
      '#698696',
    ])
    for (const swatch of swatches) {
      expect(swatch.querySelectorAll('[data-sample="navy"], [data-sample="white"]')).toHaveLength(2)
      expect(swatch.textContent).toMatch(/\d+\.\d\d:1/)
    }
    // navy on mint is AAA (11.04:1); white on mint fails (1.04:1)
    const mint = container.querySelector('[data-swatch="#F4FCFB"]')!
    expect(mint.querySelector('[data-sample="navy"]')).toHaveAttribute('data-ratio', '11.04')
    expect(
      within(mint.querySelector('[data-sample="white"]') as HTMLElement).getByText('Fail'),
    ).toBeInTheDocument()
  })

  it('shows the three type specimens and the thirteen required icons', () => {
    const { container } = inRouter(<HelloStyles />)
    expect(screen.getByRole('heading', { level: 1, name: 'Hello styles' })).toBeInTheDocument()
    expect(screen.getByText('Make room for understanding.')).toHaveClass('font-display')
    expect(container.querySelector('[data-font-sample="cantarell-400"]')).toHaveClass('font-normal')
    expect(container.querySelector('[data-font-sample="cantarell-700"]')).toHaveClass('font-bold')
    const icons = [...container.querySelectorAll('[data-icon]')]
    expect(icons.map((i) => i.getAttribute('data-icon'))).toEqual([
      'home',
      'map',
      'folder',
      'file',
      'search',
      'link',
      'unlink',
      'lock',
      'shield',
      'star',
      'filter',
      'upload',
      'zoom',
    ])
    for (const icon of icons) expect(icon.querySelector('svg')).not.toBeNull()
  })

  it('renders exactly 6 components × 4 states, hover forced, disabled really disabled', () => {
    const { container } = inRouter(<HelloStyles />)
    const cells = container.querySelectorAll('[data-component][data-state]')
    expect(cells).toHaveLength(24)
    for (const component of MATRIX_COMPONENTS)
      for (const state of MATRIX_STATES)
        expect(
          container.querySelector(`[data-component="${component.id}"][data-state="${state}"]`),
          `${component.id} × ${state}`,
        ).not.toBeNull()
    for (const cell of container.querySelectorAll('[data-state="hover"][data-component]')) {
      const id = cell.getAttribute('data-component')!
      // the node draws its hover state itself; the HTML components are forced with data-force="hover"
      const forced = id === 'concept-node' ? 'g[data-state="hover"]' : '[data-force~="hover"]'
      expect(cell.querySelector(forced), id).not.toBeNull()
    }
    for (const cell of container.querySelectorAll('[data-state="disabled"][data-component]'))
      expect(
        cell.querySelector('[disabled], [aria-disabled="true"]'),
        cell.getAttribute('data-component')!,
      ).not.toBeNull()
    // selected: pressed buttons and chip, the switch on, the file row current, the node drawn selected
    const selected = (id: string) =>
      container.querySelector(`[data-component="${id}"][data-state="selected"]`)!
    expect(selected('button-primary').querySelector('[aria-pressed="true"]')).not.toBeNull()
    expect(selected('chip').querySelector('[aria-pressed="true"]')).not.toBeNull()
    expect(selected('toggle').querySelector('[role="switch"]')).toHaveAttribute('aria-checked', 'true')
    expect(selected('file-row').querySelector('[aria-current="true"]')).not.toBeNull()
    expect(selected('concept-node').querySelector('[data-state="selected"]')).not.toBeNull()
  })

  it('lists every concept-node state, including the link target, outside the matrix', () => {
    const { container } = inRouter(<HelloStyles />)
    const strip = [...container.querySelectorAll('[data-node-state]')].map((n) =>
      n.getAttribute('data-node-state'),
    )
    expect(strip).toHaveLength(10)
    expect(strip).toContain('target')
    expect(container.querySelector('[data-component] [data-state="target"]')).toBeNull()
  })
})
