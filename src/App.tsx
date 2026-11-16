// src/App.tsx — providers, outermost first: reduced-motion policy (plan 60 §3: Motion's own "user" setting, then
// ReducedMotionPolicy, which skips the opacity animations "user" still plays) › PrivacyGate (plan 50: while locked
// it renders the lock screen INSTEAD of the router, so no route, shell, toast or portal exists behind it; PLAN D14) ›
// HashRouter (works on any static host) › routes. The TooltipProvider lives in AppShell.
import { MotionConfig } from 'motion/react'
import { HashRouter } from 'react-router'
import { ReducedMotionPolicy } from '@/app/ReducedMotionPolicy'
import { PrivacyGate } from '@/features/privacy'
import { AppRoutes } from '@/routes'

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ReducedMotionPolicy>
        <PrivacyGate>
          <HashRouter>
            <AppRoutes />
          </HashRouter>
        </PrivacyGate>
      </ReducedMotionPolicy>
    </MotionConfig>
  )
}
