// src/routes.tsx — the route table (PLAN §2). HashRouter lives in App.tsx, inside PrivacyGate.
//   inside AppShell:  /  ·  /map/:mapId (?view=folders)  ·  /library/:scope  ·  /settings/:section?  ·  /lab (lazy)
//   outside, lazy:    /hello  ·  /styles
//   anything else → /
import { lazy, Suspense, type ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { Navigate, Route, Routes } from 'react-router'
import { AppShell } from '@/app/AppShell'
import { MapRoute } from '@/app/MapRoute'
import { HomeScreen } from '@/features/home'
import { LibraryScreen } from '@/features/library'
import { SettingsPage } from '@/features/settings'

const LabPage = lazy(() => import('@/features/lab').then((m) => ({ default: m.LabPage })))
const HelloWorld = lazy(() => import('@/features/hello').then((m) => ({ default: m.HelloWorld })))
const HelloStyles = lazy(() => import('@/features/hello').then((m) => ({ default: m.HelloStyles })))

/** Quiet fallback while a lazy chunk loads: it fills the same space the page will. */
function Loading({ fullScreen = false }: { fullScreen?: boolean }) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={
        fullScreen ? 'grid h-dvh place-items-center bg-canvas' : 'grid flex-1 place-items-center p-10'
      }
    >
      <LoaderCircle className="size-5 animate-spin text-mist-600" strokeWidth={1.75} aria-hidden="true" />
      <span className="sr-only">Loading…</span>
    </div>
  )
}

function Lazy({ children, fullScreen }: { children: ReactNode; fullScreen?: boolean }) {
  return <Suspense fallback={<Loading fullScreen={fullScreen} />}>{children}</Suspense>
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomeScreen />} />
        <Route path="map/:mapId" element={<MapRoute />} />
        <Route path="library/:scope" element={<LibraryScreen />} />
        <Route path="settings/:section?" element={<SettingsPage />} />
        <Route
          path="lab"
          element={
            <Lazy>
              <LabPage />
            </Lazy>
          }
        />
      </Route>
      <Route
        path="hello"
        element={
          <Lazy fullScreen>
            <HelloWorld />
          </Lazy>
        }
      />
      <Route
        path="styles"
        element={
          <Lazy fullScreen>
            <HelloStyles />
          </Lazy>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
