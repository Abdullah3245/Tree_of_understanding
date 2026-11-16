import { useEffect, useState } from 'react'
import { Network, Plus, RotateCcw, ShieldCheck, Upload } from 'lucide-react'
import { motion } from 'motion/react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Count } from '@/components/ui/count'
import { EmptyState } from '@/components/ui/empty-state'
import { RevealText } from '@/components/ui/reveal-text'
import { SkeletonCard, SkeletonFileRow, SkeletonGroup } from '@/components/ui/skeleton'
import { MapCard } from '@/features/home/MapCard'
import { RecentList } from '@/features/home/RecentList'
import { SampleBanner } from '@/features/home/SampleBanner'
import { openShellDialog } from '@/features/home/shell'
import { UnlinkedList } from '@/features/home/UnlinkedList'
import { ShareLinkBanner } from '@/features/privacy'
import { GREETING, plural, TAGLINE } from '@/lib/copy'
import { listItem } from '@/lib/motion'
import { workspace } from '@/lib/persist'
import { identityOf } from '@/lib/privacy'
import { useAppStore } from '@/lib/store'
import { useMaps, useView } from '@/lib/store/hooks'

// The heading reveal and the list entrance play on the first visit to Home in a session only (plan 60 §3).
let enteredThisSession = false
const HOME_TITLE = 'Make room for understanding.'

/**
 * Home (plan 60 §6.1): greeting, the student's maps drawn from their real concepts, the files waiting for a
 * connection (with on-device suggestions, R10) and the recently opened files. Demo mode reaches every part through the
 * one view selector: private files leave the lists, counts roll and the greeting says "Demo Student" (D14).
 */
export function HomeScreen() {
  const booted = useAppStore((s) => s.booted)
  const view = useView()
  const maps = useMaps()
  const { greetingName } = identityOf(view)
  const [animate] = useState(() => !enteredThisSession)
  useEffect(() => {
    enteredThisSession = true
  }, [])

  return (
    <div data-screen="home" className="mx-auto flex w-full max-w-[1120px] flex-col px-10 pt-8 pb-10">
      {/* Banners sit outside the gap stack and carry their own space below, so one can collapse away smoothly. */}
      {booted && (
        <div className="flex flex-col">
          <ShareLinkBanner className="mb-10" />
          <SampleBanner />
        </div>
      )}

      <div className="flex flex-col gap-10">
        <header className="flex items-end justify-between gap-8">
          <div className="min-w-0">
            {/* The word-by-word entrance plays once per session; coming back to Home shows the heading at rest. */}
            {animate ? (
              <RevealText text={HOME_TITLE} className="font-display text-5xl text-ink" />
            ) : (
              <h1 className="font-display text-5xl text-ink">{HOME_TITLE}</h1>
            )}
            <p className="mt-3 max-w-[60ch] text-base text-ink-muted" data-testid="home-greeting">
              {GREETING.homeLede(greetingName)}
            </p>
          </div>
          <Button
            variant="secondary"
            className="shrink-0"
            onClick={() => openShellDialog({ kind: 'addFiles' })}
          >
            <Upload aria-hidden="true" strokeWidth={1.75} />
            Add files
          </Button>
        </header>

        {!booted ? (
          <HomeSkeleton />
        ) : maps.length === 0 ? (
          <EmptyState
            size="page"
            backdrop
            icon={Network}
            title="Make space for a new subject."
            body="Create a map, or bring back the starter maps."
            className="rounded-xl border border-line bg-surface"
            action={
              <Button onClick={() => openShellDialog({ kind: 'newMap' })}>
                <Plus aria-hidden="true" strokeWidth={1.75} />
                New map
              </Button>
            }
            secondary={
              <Button variant="secondary" onClick={() => workspace.resetWorkspace()}>
                <RotateCcw aria-hidden="true" strokeWidth={1.75} />
                Restore starter maps
              </Button>
            }
          />
        ) : (
          <>
            <section aria-labelledby="home-maps">
              <div className="flex items-end justify-between gap-4">
                <div className="min-w-0">
                  <h2 id="home-maps" className="flex items-center gap-2.5 font-display text-2xl text-ink">
                    Your maps
                    <Count value={maps.length} label={plural(maps.length, 'map')} />
                  </h2>
                  <p className="mt-1 text-sm text-ink-muted">
                    A place for every idea. A connection for every insight.
                  </p>
                </div>
                <Button
                  variant="ghost"
                  className="shrink-0"
                  onClick={() => openShellDialog({ kind: 'newMap' })}
                >
                  <Plus aria-hidden="true" strokeWidth={1.75} />
                  New map
                </Button>
              </div>
              <ul className="mt-4 grid grid-cols-3 gap-5">
                {maps.map((map, i) => (
                  <motion.li key={map.id} layout="position" {...(animate ? listItem(i) : {})}>
                    <MapCard map={map} />
                  </motion.li>
                ))}
              </ul>
            </section>

            {/* Stacked below 1440 px so the waiting rows keep room for the name, the suggestion and Link. */}
            <div className="grid grid-cols-1 items-start gap-10 wide:grid-cols-[7fr_5fr] wide:gap-6">
              <UnlinkedList animate={animate} />
              <RecentList animate={animate} />
            </div>
          </>
        )}
      </div>
      <footer className="mt-10 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-5 text-sm text-ink-muted">
        <ShieldCheck className="size-4 shrink-0 text-blue-600" strokeWidth={1.75} aria-hidden="true" />
        <span>{TAGLINE.oneFile}</span>
        <Button asChild variant="link" className="text-sm">
          <Link to="/settings/demo">Privacy &amp; demo settings</Link>
        </Button>
      </footer>
    </div>
  )
}

function HomeSkeleton() {
  return (
    <SkeletonGroup label="Loading your workspace…" className="flex flex-col gap-10">
      <div className="grid grid-cols-3 gap-5">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
      <div className="grid grid-cols-1 gap-10 wide:grid-cols-[7fr_5fr] wide:gap-6">
        <div className="rounded-lg border border-line bg-surface p-2">
          {[0, 1, 2, 3].map((i) => (
            <SkeletonFileRow key={i} />
          ))}
        </div>
        <div className="rounded-lg border border-line bg-surface p-2">
          {[0, 1, 2, 3].map((i) => (
            <SkeletonFileRow key={i} />
          ))}
        </div>
      </div>
    </SkeletonGroup>
  )
}
