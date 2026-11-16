// src/features/privacy/useDemoRouteGuard.ts — Demo mode never shows a hidden file because of the URL (plan 50 §2.2).
// Mount once inside the router (AppShell). A `?file=` that names a file Demo mode hides is dropped from the address with
// a replace, so Back cannot bring it back either.
import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { withoutHiddenFile } from '@/lib/privacy/demo'
import { selectView, useAppStore } from '@/lib/store'

export function useDemoRouteGuard(): void {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const next = useAppStore((s) => withoutHiddenFile(search, selectView(s)))
  useEffect(() => {
    if (next !== null) navigate({ pathname, search: next }, { replace: true })
  }, [next, pathname, navigate])
}
