// R1 Hello world — /hello, outside the shell. One screen that proves React 18 + TypeScript + Vite run, from both the
// dev server and a production build, at 1280 × 800. No store, no data access, no font beyond the global link.
import { version as reactVersion, useEffect, useState } from 'react'
import { CircleCheck, Maximize } from 'lucide-react'
import { motion } from 'motion/react'
import { Link } from 'react-router'
import { BrandMark } from '@/components/ui/brand-mark'
import { Button } from '@/components/ui/button'
import { enter } from '@/lib/motion'
import { useLightTheme } from '@/lib/theme'

const TARGET_VIEWPORT = { width: 1280, height: 800 } as const
const BUILD_MODE_LABEL = import.meta.env.MODE === 'production' ? 'production build' : 'dev server'

const readViewport = () => ({ width: window.innerWidth, height: window.innerHeight })

function useViewport(): { width: number; height: number } {
  const [size, setSize] = useState(readViewport)
  useEffect(() => {
    const onResize = () => setSize(readViewport())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return size
}

export function HelloWorld() {
  useLightTheme() // R1/R2 evidence shows the exact brand colours, so these pages never switch to dark
  const { width, height } = useViewport()
  const fits = width >= TARGET_VIEWPORT.width && height >= TARGET_VIEWPORT.height

  useEffect(() => {
    const previous = document.title
    document.title = 'Hello world · Tree of Understanding'
    return () => {
      document.title = previous
    }
  }, [])

  return (
    <main className="grid min-h-dvh place-items-center paper-dots px-6 py-16 text-ink">
      <motion.div
        className="flex flex-col items-center text-center"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={enter('reveal')}
      >
        <BrandMark size={48} title="Tree of Understanding" />
        <h1 className="mt-8 font-display text-display text-ink">Hello world</h1>
        <p className="mt-5 text-base text-ink-muted">
          React {reactVersion} · TypeScript · Vite ·{' '}
          <span data-testid="build-mode" className="font-bold text-ink">
            {BUILD_MODE_LABEL}
          </span>
        </p>
        <p
          className="mt-3 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-sm text-ink-muted tabular-nums shadow-xs"
          data-testid="viewport"
          data-fits={fits}
        >
          {fits ? (
            <CircleCheck className="size-4 text-success" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Maximize className="size-4 text-mist-700" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>
            {width} × {height}
          </span>
          <span className="sr-only">
            {fits
              ? 'The window is at least 1280 by 800.'
              : 'The window is smaller than the 1280 by 800 target.'}
          </span>
        </p>
        <div className="mt-10 flex items-center gap-5">
          <Button asChild variant="secondary">
            <Link to="/styles">Hello styles</Link>
          </Button>
          <Button asChild variant="link">
            <Link to="/">Open the app</Link>
          </Button>
        </div>
      </motion.div>
    </main>
  )
}
