// src/features/settings/SettingsPage.tsx — #/settings/:section? (plan 50 §5, PLAN D13). One scrolling page: a sticky
// section list at the left, sections at the right. The `section` param scrolls its section into view and focuses its
// heading; scrolling by hand moves the highlight in the list.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  FolderOpen,
  Globe,
  HardDrive,
  Keyboard,
  LockKeyhole,
  Share2,
  ShieldCheck,
  SunMoon,
  type LucideIcon,
} from 'lucide-react'
import { Link, useParams } from 'react-router'
import { prefersReducedMotion } from '@/lib/motion'
import { identityOf } from '@/lib/privacy/demo'
import { useView } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'
import { NETWORK_COPY, SETTINGS_COPY } from '@/features/privacy/copy'
import { DemoSettings } from '@/features/privacy/DemoSettings'
import { LockSettings } from '@/features/privacy/LockSettings'
import { NetworkPanel } from '@/features/privacy/NetworkPanel'
import { AppearanceSettings } from '@/features/settings/AppearanceSettings'
import { DataSettings } from '@/features/settings/DataSettings'
import { KeyboardSettings } from '@/features/settings/KeyboardSettings'
import { ProfileSettings } from '@/features/settings/ProfileSettings'
import { SyncSettings } from '@/features/settings/SyncSettings'
import { WorkspaceSettings } from '@/features/settings/WorkspaceSettings'
import {
  SETTINGS_SECTIONS,
  isSettingsSection,
  sectionDomId,
  type SettingsSection,
} from '@/features/settings/sections'

const ICON: Record<Exclude<SettingsSection, 'profile'>, LucideIcon> = {
  appearance: SunMoon,
  workspace: FolderOpen,
  demo: ShieldCheck,
  lock: LockKeyhole,
  network: Globe,
  sync: Share2,
  data: HardDrive,
  keyboard: Keyboard,
}

function NetworkSettings() {
  return (
    <div className="grid gap-5 border-t border-line pt-5">
      <p className="max-w-[64ch] text-sm text-ink">{NETWORK_COPY.intro}</p>
      <NetworkPanel />
    </div>
  )
}

/** Distance from the viewport top that a section's top must pass to count as the current one. */
const SPY_LINE_PX = 140

const BODY: Record<SettingsSection, () => ReactNode> = {
  profile: () => <ProfileSettings />,
  appearance: () => <AppearanceSettings />,
  workspace: () => <WorkspaceSettings />,
  demo: () => <DemoSettings />,
  lock: () => <LockSettings />,
  network: () => <NetworkSettings />,
  sync: () => <SyncSettings />,
  data: () => <DataSettings />,
  keyboard: () => <KeyboardSettings />,
}

/** Scrolls to a section and moves keyboard focus to its heading (so screen readers land there too). */
function reveal(id: SettingsSection): void {
  const section = document.getElementById(sectionDomId(id))
  section?.scrollIntoView?.({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  section?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
}

export function SettingsPage() {
  const params = useParams()
  const requested = isSettingsSection(params.section) ? params.section : null
  const [spied, setSpied] = useState<SettingsSection | null>(null)
  // A new route request outranks the scroll spy until the next scroll.
  const [seen, setSeen] = useState(requested)
  if (requested !== seen) {
    setSeen(requested)
    setSpied(null)
  }
  const active = spied ?? requested ?? 'profile'
  const view = useView()
  const initial = identityOf(view).initial

  // The route asked for a section (sidebar, status bar, ⌘,, a "Set a passcode first" redirect …).
  useEffect(() => {
    if (requested) reveal(requested)
  }, [requested])

  // Scroll spy: the current section is the last one whose top has passed a line near the top of the viewport. At the
  // very bottom (short last sections never reach that line) the requested section wins if it is on screen.
  const page = useRef<HTMLDivElement>(null)
  const requestedRef = useRef(requested)
  useEffect(() => {
    requestedRef.current = requested
  }, [requested])
  useEffect(() => {
    let frame = 0
    const measure = (scroller: Element) => {
      frame = 0
      const tops = SETTINGS_SECTIONS.map((s) => ({
        id: s.id,
        top: document.getElementById(sectionDomId(s.id))?.getBoundingClientRect().top ?? Infinity,
      }))
      let current = tops[0]!.id
      for (const t of tops) if (t.top <= SPY_LINE_PX) current = t.id
      const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
      if (atBottom && scroller.scrollTop > 0) {
        const wanted = tops.find((t) => t.id === requestedRef.current)
        current = wanted && wanted.top < window.innerHeight ? wanted.id : tops.at(-1)!.id
      }
      setSpied(current)
    }
    const onScroll = (e: Event) => {
      const scroller = e.target === document ? document.scrollingElement : (e.target as Element)
      if (!scroller || !page.current || !scroller.contains(page.current)) return // an inner list scrolled
      if (!frame) frame = requestAnimationFrame(() => measure(scroller))
    }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true })
      cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <div ref={page} data-settings-page="" className="mx-auto w-full max-w-[1000px] px-8 pt-10 pb-24">
      <header className="mb-10">
        <h1 className="font-display text-4xl text-ink">{SETTINGS_COPY.title}</h1>
        <p className="mt-2 text-base text-ink-muted">{SETTINGS_COPY.lede}</p>
      </header>

      <div className="grid grid-cols-[200px_minmax(0,1fr)] items-start gap-12">
        <nav aria-label={SETTINGS_COPY.navLabel} className="sticky top-6">
          <ul className="grid gap-0.5">
            {SETTINGS_SECTIONS.map((s) => {
              const current = active === s.id
              const Icon = s.id === 'profile' ? null : ICON[s.id]
              return (
                <li key={s.id}>
                  <Link
                    to={`/settings/${s.id}`}
                    replace
                    aria-current={current ? 'location' : undefined}
                    onClick={() => {
                      setSpied(s.id)
                      if (s.id === requested) reveal(s.id) // same URL: the effect will not run
                    }}
                    className={cn(
                      'flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors',
                      current
                        ? 'bg-surface font-bold text-ink shadow-xs'
                        : 'text-ink-muted hover:bg-mist-200/70 hover:text-ink',
                    )}
                  >
                    {Icon ? (
                      <Icon
                        className={cn('size-4 shrink-0', current ? 'text-blue-600' : 'text-mist-600')}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className={cn(
                          'grid size-4 shrink-0 place-items-center rounded-full font-display text-xs leading-none',
                          current ? 'bg-action text-white' : 'bg-mist-300 text-mist-900',
                        )}
                      >
                        {initial}
                      </span>
                    )}
                    <span className="truncate">{s.nav}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="max-w-[720px] min-w-0">
          {SETTINGS_SECTIONS.map((s) => (
            <section
              key={s.id}
              id={sectionDomId(s.id)}
              data-settings-section={s.id}
              aria-labelledby={`${sectionDomId(s.id)}-title`}
              className="scroll-mt-6 pb-14 last:pb-0"
            >
              <h2
                id={`${sectionDomId(s.id)}-title`}
                tabIndex={-1}
                className="font-display text-2xl text-ink outline-none"
              >
                {s.heading}
              </h2>
              {s.lede && <p className="mt-1 mb-4 text-sm text-ink-muted">{s.lede}</p>}
              {!s.lede && <div className="mb-4" />}
              {BODY[s.id]()}
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
