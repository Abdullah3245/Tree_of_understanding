// src/features/hello/palette.ts — the colour data Hello styles shows (R2). The hex values mirror the @theme tokens of
// src/styles/index.css (palette.test.ts fails when they drift). The swatches are painted with the token classes listed
// here, so what you see is the real token; the hex is only needed to compute contrast in the page.

export interface BrandColour {
  /** Brief order: blue, silver, navy, mint, slate. */
  name: 'Blue' | 'Silver' | 'Navy' | 'Mint' | 'Slate'
  token: string // CSS custom property in @theme
  hex: string // upper case, as the brief writes it (and as e2e/support/data.ts PALETTE lists it)
  swatch: string // Tailwind class that paints the swatch from the token
  role: string
}

export const BRAND_COLOURS: readonly BrandColour[] = [
  {
    name: 'Blue',
    token: '--color-blue',
    hex: '#5289AD',
    swatch: 'bg-blue',
    role: 'The one accent: action, selection, focus',
  },
  {
    name: 'Silver',
    token: '--color-silver',
    hex: '#ACBCBF',
    swatch: 'bg-silver',
    role: 'Hairlines and quiet fills',
  },
  { name: 'Navy', token: '--color-navy', hex: '#243C4C', swatch: 'bg-navy', role: 'Ink for every word' },
  {
    name: 'Mint',
    token: '--color-mint',
    hex: '#F4FCFB',
    swatch: 'bg-mint',
    role: 'The canvas and the map paper',
  },
  {
    name: 'Slate',
    token: '--color-slate',
    hex: '#698696',
    swatch: 'bg-slate',
    role: 'Control borders and edges',
  },
]

/** The two text samples drawn on every swatch. */
export const SAMPLE_INKS = [
  { id: 'navy', label: 'Navy text', hex: '#243C4C', className: 'text-navy' },
  { id: 'white', label: 'White text', hex: '#FFFFFF', className: 'text-white' },
] as const

export interface RampStep {
  step: string
  hex: string
  className: string // bg utility
  token: string
}

const step = (ramp: 'mist' | 'blue', s: string, hex: string, className: string): RampStep => ({
  step: s,
  hex,
  className,
  token: `--color-${ramp}-${s}`,
})

/** mist: mint → silver → slate → navy (50/400/600/900 are the brand hexes). Class names are literal for Tailwind. */
export const MIST_RAMP: readonly RampStep[] = [
  step('mist', '50', '#f4fcfb', 'bg-mist-50'),
  step('mist', '100', '#ecf5f4', 'bg-mist-100'),
  step('mist', '200', '#dee9e8', 'bg-mist-200'),
  step('mist', '300', '#cad7d8', 'bg-mist-300'),
  step('mist', '400', '#acbcbf', 'bg-mist-400'),
  step('mist', '500', '#8aa1aa', 'bg-mist-500'),
  step('mist', '600', '#698696', 'bg-mist-600'),
  step('mist', '700', '#4c6778', 'bg-mist-700'),
  step('mist', '800', '#375161', 'bg-mist-800'),
  step('mist', '900', '#243c4c', 'bg-mist-900'),
  step('mist', '950', '#152936', 'bg-mist-950'),
]

/** blue: brand blue at 500, same hue, lightness steps. */
export const BLUE_RAMP: readonly RampStep[] = [
  step('blue', '50', '#f0f8fe', 'bg-blue-50'),
  step('blue', '100', '#def0fd', 'bg-blue-100'),
  step('blue', '200', '#c2e1f7', 'bg-blue-200'),
  step('blue', '300', '#9bc7e6', 'bg-blue-300'),
  step('blue', '400', '#73a7ca', 'bg-blue-400'),
  step('blue', '500', '#5289ad', 'bg-blue-500'),
  step('blue', '600', '#3b7193', 'bg-blue-600'),
  step('blue', '700', '#2e5c79', 'bg-blue-700'),
  step('blue', '800', '#254961', 'bg-blue-800'),
  step('blue', '900', '#1d394a', 'bg-blue-900'),
]

export interface TextPair {
  text: string // label of the text colour
  textHex: string
  textClass: string
  bg: string
  bgHex: string
  bgClass: string
  where: string
}

const pair = (
  text: string,
  textHex: string,
  textClass: string,
  bg: string,
  bgHex: string,
  bgClass: string,
  where: string,
): TextPair => ({ text, textHex, textClass, bg, bgHex, bgClass, where })

/** Plan 60 §2.3: every text pair the app uses. Ratios are computed live on the page. */
export const TEXT_PAIRS: readonly TextPair[] = [
  pair('Navy', '#243c4c', 'text-navy', 'mint', '#f4fcfb', 'bg-mint', 'Body text, names'),
  pair('Navy', '#243c4c', 'text-navy', 'white', '#ffffff', 'bg-white', 'Cards, panels, dialogs'),
  pair('Navy', '#243c4c', 'text-navy', 'mist-100', '#ecf5f4', 'bg-mist-100', 'Sidebar, status bar'),
  pair('Navy', '#243c4c', 'text-navy', 'blue-100', '#def0fd', 'bg-blue-100', 'Selected rows'),
  pair('mist-700', '#4c6778', 'text-mist-700', 'mint', '#f4fcfb', 'bg-mint', 'Meta, placeholders'),
  pair('mist-700', '#4c6778', 'text-mist-700', 'white', '#ffffff', 'bg-white', 'Descriptions on cards'),
  pair('mist-700', '#4c6778', 'text-mist-700', 'mist-200', '#dee9e8', 'bg-mist-200', 'Text on hovered rows'),
  pair('mist-800', '#375161', 'text-mist-800', 'mist-200', '#dee9e8', 'bg-mist-200', 'Count pills'),
  pair('White', '#ffffff', 'text-white', 'blue-600', '#3b7193', 'bg-blue-600', 'Primary button'),
  pair('blue-600', '#3b7193', 'text-blue-600', 'white', '#ffffff', 'bg-white', 'Links'),
  pair(
    'blue-800',
    '#254961',
    'text-blue-800',
    'blue-100',
    '#def0fd',
    'bg-blue-100',
    'Selected chip, suggestion',
  ),
  pair('Mint', '#f4fcfb', 'text-mint', 'navy', '#243c4c', 'bg-navy', 'Toast, link banner, tooltip'),
  pair('blue-300', '#9bc7e6', 'text-blue-300', 'navy', '#243c4c', 'bg-navy', 'Undo in a toast'),
  pair('Danger', '#a43b38', 'text-danger', 'white', '#ffffff', 'bg-white', 'Errors'),
  pair('Success', '#2a7257', 'text-success', 'success-soft', '#ecf5f0', 'bg-success-soft', 'Saved, done'),
  pair(
    'Warning',
    '#85581b',
    'text-warning',
    'warning-soft',
    '#f8f1e9',
    'bg-warning-soft',
    'Permission, local only',
  ),
]
