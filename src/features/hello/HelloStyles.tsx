// R2 Hello styles — /styles, outside the shell. The design system on one page: five colours with live contrast, the
// two Google Fonts faces with a loaded check, the thirteen required icons (and every icon the app uses), and the six
// core components in their default, hover, selected and disabled states.
import { useEffect, type ReactNode } from 'react'
import { CircleCheck, LoaderCircle, TriangleAlert, ZoomOut } from 'lucide-react'
import { Link } from 'react-router'
import { BrandMark } from '@/components/ui/brand-mark'
import { Button } from '@/components/ui/button'
import { CORE_ICONS, ICONS } from '@/components/ui/icons'
import { APP_NAME } from '@/lib/copy'
import { useFontStatus, type FontStatus } from '@/lib/fonts'
import { cn } from '@/lib/utils'
import { BrandSwatches, Ramps, TextPairsTable } from './ColorSwatches'
import { ComponentMatrix, LiveComponents, NodeStateStrip } from './ComponentMatrix'
import { useLightTheme } from '@/lib/theme'

const SECTIONS = [
  { id: 'colour', label: 'Colour' },
  { id: 'type', label: 'Type' },
  { id: 'icons', label: 'Icons' },
  { id: 'components', label: 'Components' },
] as const

/** The note Jimmy reads in the user flow (plan 20's BFS note), used as the reading sample. */
const NOTE_REGULAR =
  'In an unweighted graph, BFS visits nodes in order of distance. The first time it reaches a node is along a shortest path.'
const NOTE_BOLD =
  'When edges have weights, this breaks. Use Dijkstra’s algorithm instead: a priority queue replaces the FIFO queue.'

const TYPE_SCALE: ReadonlyArray<{
  step: string
  size: string
  family: 'Fjalla One' | 'Cantarell'
  role: string
  className: string
}> = [
  {
    step: 'xs',
    size: '12 / 16',
    family: 'Cantarell',
    role: 'Meta, counts, pills, status bar',
    className: 'text-xs',
  },
  { step: 'sm', size: '14 / 20', family: 'Cantarell', role: 'Interface default', className: 'text-sm' },
  { step: 'base', size: '16 / 24', family: 'Cantarell', role: 'Reading text, ledes', className: 'text-base' },
  { step: 'lg', size: '18 / 26', family: 'Cantarell', role: 'Wordmark, palette input', className: 'text-lg' },
  {
    step: 'xl',
    size: '20 / 26',
    family: 'Fjalla One',
    role: 'Popover and empty-state titles',
    className: 'font-display text-xl',
  },
  {
    step: '2xl',
    size: '24 / 30',
    family: 'Fjalla One',
    role: 'Dialog titles, section headings',
    className: 'font-display text-2xl',
  },
  {
    step: '3xl',
    size: '30 / 36',
    family: 'Fjalla One',
    role: 'Map title, concept name',
    className: 'font-display text-3xl',
  },
  {
    step: '4xl',
    size: '36 / 42',
    family: 'Fjalla One',
    role: 'Page titles',
    className: 'font-display text-4xl',
  },
  {
    step: '5xl',
    size: '48 / 52',
    family: 'Fjalla One',
    role: 'Home title',
    className: 'font-display text-5xl',
  },
  {
    step: 'display',
    size: '72 / 72',
    family: 'Fjalla One',
    role: '“Hello world” only',
    className: 'font-display text-display',
  },
]

function Section({
  id,
  title,
  lede,
  children,
}: {
  id: string
  title: string
  lede: string
  children: ReactNode
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-20 flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h2 id={`${id}-title`} tabIndex={-1} className="font-display text-3xl outline-none">
          {title}
        </h2>
        <p className="max-w-[64ch] text-base text-ink-muted">{lede}</p>
      </header>
      {children}
    </section>
  )
}

function FontTick({ loaded, ready }: { loaded: boolean; ready: boolean }) {
  if (!ready)
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted" data-font-status="checking">
        <LoaderCircle className="size-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
        Checking the font…
      </span>
    )
  return loaded ? (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-bold text-success"
      data-font-status="loaded"
    >
      <CircleCheck className="size-3.5" strokeWidth={2} aria-hidden="true" />
      Loaded from Google Fonts
    </span>
  ) : (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-bold text-warning"
      data-font-status="fallback"
    >
      <TriangleAlert className="size-3.5" strokeWidth={2} aria-hidden="true" />
      Fallback font in use
    </span>
  )
}

function TypeSpecimen({
  name,
  detail,
  loaded,
  fonts,
  children,
}: {
  name: string
  detail: string
  loaded: boolean
  fonts: FontStatus
  children: ReactNode
}) {
  return (
    <div className="grid gap-4 border-t border-line py-6 first:border-t-0 first:pt-0 md:grid-cols-[220px_1fr] md:gap-8">
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-bold">{name}</p>
        <p className="text-xs text-ink-muted">{detail}</p>
        <FontTick loaded={loaded} ready={fonts.ready} />
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

function TypeSection() {
  const fonts = useFontStatus()
  return (
    <>
      <div className="rounded-lg border border-line bg-surface p-6 shadow-xs">
        <TypeSpecimen
          name="Fjalla One"
          detail="Headings that name something · one weight"
          loaded={fonts.fjalla}
          fonts={fonts}
        >
          <p className="font-display text-5xl" data-font-sample="fjalla">
            Make room for understanding.
          </p>
        </TypeSpecimen>
        <TypeSpecimen
          name="Cantarell Regular"
          detail="Reading text and interface · 400"
          loaded={fonts.cantarell400}
          fonts={fonts}
        >
          <p className="max-w-[64ch] text-base font-normal" data-font-sample="cantarell-400">
            {NOTE_REGULAR}
          </p>
        </TypeSpecimen>
        <TypeSpecimen
          name="Cantarell Bold"
          detail="Labels, names, buttons · 700"
          loaded={fonts.cantarell700}
          fonts={fonts}
        >
          <p className="max-w-[64ch] text-base font-bold" data-font-sample="cantarell-700">
            {NOTE_BOLD}
          </p>
        </TypeSpecimen>
      </div>
      <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-xs">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Type scale</caption>
          <thead className="bg-muted text-xs text-ink-muted">
            <tr>
              <th scope="col" className="h-9 w-20 px-4 font-bold">
                Step
              </th>
              <th scope="col" className="w-24 px-4 font-bold">
                Size / line
              </th>
              <th scope="col" className="w-28 px-4 font-bold">
                Family
              </th>
              <th scope="col" className="w-60 px-4 font-bold">
                Role
              </th>
              <th scope="col" className="px-4 font-bold">
                Sample
              </th>
            </tr>
          </thead>
          <tbody>
            {TYPE_SCALE.map((row) => (
              <tr key={row.step} className="border-t border-line align-middle">
                <td className="px-4 py-3 font-bold tabular-nums">{row.step}</td>
                <td className="px-4 py-3 text-ink-muted tabular-nums">{row.size}</td>
                <td className="px-4 py-3 text-ink-muted">{row.family}</td>
                <td className="px-4 py-3 text-ink-muted">{row.role}</td>
                <td className="max-w-0 truncate px-4 py-3">
                  <span className={row.className}>Pick up a thought</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

function IconSection() {
  const core = CORE_ICONS.filter((entry) => entry.name !== 'zoom out')
  const all = Object.entries(ICONS)
  return (
    <>
      <ul
        className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3"
        aria-label="The thirteen required icons"
      >
        {core.map(({ name, icon: Icon }) => (
          <li
            key={name}
            data-icon={name}
            className="flex h-24 flex-col items-center justify-center gap-2.5 rounded-lg border border-line bg-surface shadow-xs"
          >
            <span className="flex items-center gap-1.5 text-ink">
              <Icon className="size-6" strokeWidth={1.75} aria-hidden="true" />
              {name === 'zoom' && <ZoomOut className="size-6" strokeWidth={1.75} aria-hidden="true" />}
            </span>
            <span className="text-xs font-bold text-ink-muted">{name}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-3">
        <h3 className="text-base font-bold">
          Every icon in the app{' '}
          <span className="font-normal text-ink-muted tabular-nums">· {all.length}</span>
        </h3>
        <ul
          className="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-x-3 gap-y-1 rounded-lg border border-line bg-surface p-4"
          aria-label="Every icon in the app"
        >
          {all.map(([name, Icon]) => (
            <li key={name} className="flex h-9 min-w-0 items-center gap-2 px-1 text-ink" title={name}>
              <Icon className="size-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="min-w-0 text-xs break-words text-ink-muted">{name}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

export function HelloStyles() {
  useLightTheme() // R1/R2 evidence shows the exact brand colours, so these pages never switch to dark
  useEffect(() => {
    const previous = document.title
    document.title = 'Hello styles · Tree of Understanding'
    return () => {
      document.title = previous
    }
  }, [])

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <header className="sticky top-0 z-(--z-sticky) border-b border-line bg-canvas/90 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1180px] items-center gap-6 px-4 md:px-12">
          <Link to="/" className="flex items-center gap-2 rounded-md" aria-label={`${APP_NAME} home`}>
            <BrandMark />
            <span className="font-display text-lg">{APP_NAME}</span>
          </Link>
          <nav aria-label="Sections" className="ml-auto flex items-center gap-1">
            {SECTIONS.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                onClick={(e) => {
                  // HashRouter owns the URL hash: scroll instead of navigating.
                  e.preventDefault()
                  const target = document.getElementById(s.id)
                  target?.scrollIntoView({ block: 'start' })
                  target?.querySelector('h2')?.focus({ preventScroll: true })
                }}
                className="rounded-md px-3 py-1.5 text-sm text-ink-muted transition-colors hover:bg-mist-100 hover:text-ink max-md:hidden"
              >
                {s.label}
              </a>
            ))}
            <Button asChild variant="secondary" size="sm" className="ml-3">
              <Link to="/hello">Hello world</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="mx-auto flex max-w-[1180px] flex-col gap-16 px-4 py-12 md:px-12">
        <div className="flex flex-col gap-3">
          <h1 className="font-display text-4xl">Hello styles</h1>
          <p className="max-w-[64ch] text-base text-ink-muted">
            Five colours, two typefaces, thirteen icons and six core components, each in its default, hover,
            selected and disabled state.
          </p>
        </div>

        <Section
          id="colour"
          title="Colour"
          lede="Navy is the ink, blue the one accent, mint the canvas. Each swatch shows navy and white text with its contrast ratio, worked out in this page."
        >
          <BrandSwatches />
          <Ramps />
          <div className="flex flex-col gap-3">
            <h3 className="text-base font-bold">Text pairs used in the app</h3>
            <TextPairsTable />
          </div>
        </Section>

        <Section
          id="type"
          title="Type"
          lede="Fjalla One names things; Cantarell does the reading and the work. Both load from Google Fonts, and nothing in the app is smaller than 12 px."
        >
          <TypeSection />
        </Section>

        <Section
          id="icons"
          title="Icons"
          lede="Lucide line icons at a 1.75 stroke. The thirteen the requirements name come first."
        >
          <IconSection />
        </Section>

        <Section
          id="components"
          title="Components"
          lede="The same components the app renders, frozen in each state. Try the live row below with the mouse and with Tab, Enter and Space."
        >
          <ComponentMatrix />
          <div className="flex flex-col gap-3">
            <h3 className="text-base font-bold">Every state of a concept node</h3>
            <NodeStateStrip />
          </div>
          <div className="flex flex-col gap-3">
            <h3 className="text-base font-bold">Try them</h3>
            <LiveComponents />
          </div>
        </Section>

        <footer
          className={cn('flex items-center justify-between border-t border-line pt-6 text-sm text-ink-muted')}
        >
          <p>Ratios use the WCAG 2 relative-luminance formula, computed in this page.</p>
          <Button asChild variant="link">
            <Link to="/">Open the app</Link>
          </Button>
        </footer>
      </main>
    </div>
  )
}
