// src/lib/store/workspaceSlice.ts — plain workspace state + synchronous setters. All async work (boot, scan, save)
// lives in src/lib/persist/workspace.ts, which owns the non-serialisable provider and calls these setters.
import { applyReconcile, planReconcile } from '@/lib/fs/reconcile'
import { comparePaths, splitPath } from '@/lib/model/paths'
import { EMPTY_LOCAL } from '@/lib/model/types'
import { STORE_TOAST } from '@/lib/store/messages'
import { EMPTY_SET } from '@/lib/store/uiSlice'
import { RECENT_LIMIT, type AppSlice, type ScanState, type WorkspaceSlice } from '@/lib/store/types'

const emptyScan = (): ScanState => ({
  files: [],
  byPath: new Map(),
  status: 'idle',
  scannedAt: null,
  durationMs: null,
  truncated: false,
  fromCache: false,
})

export const createWorkspaceSlice: AppSlice<WorkspaceSlice> = (set, get) => ({
  booted: false,
  readOnly: false,
  source: { id: 'sample', kind: 'sample', name: 'Sample workspace' },
  connection: 'connected',
  scan: emptyScan(),
  ambiguous: {},
  renamed: {},
  save: { state: 'saved', savedAt: null, error: null },
  externalChange: null,
  activity: null,
  local: EMPTY_LOCAL,

  hydrate({ source, index, scan, local, prefs, connection }) {
    set({
      booted: true,
      source,
      connection,
      local,
      prefs,
      ambiguous: {},
      renamed: {},
      externalChange: null,
      linking: null,
      pendingLink: null,
      dropTarget: null,
      unlockedFiles: EMPTY_SET, // another workspace: nothing it holds was unlocked here
      save: { state: 'saved', savedAt: null, error: null },
      scan: scan
        ? {
            ...emptyScan(),
            files: scan.files,
            byPath: new Map(scan.files.map((f) => [f.path, f])),
            scannedAt: scan.scannedAt,
            durationMs: scan.durationMs,
            truncated: scan.truncated,
            fromCache: true,
          }
        : emptyScan(),
    })
    get().loadIndex(index)
  },
  setConnection(connection) {
    if (get().connection !== connection) set({ connection })
  },
  setReadOnly(readOnly) {
    set({ readOnly })
  },
  setScanStatus(status) {
    set((s) => ({ scan: { ...s.scan, status } }))
  },
  setScan(result, fromCache = false, previous) {
    const byPath = new Map(result.files.map((f) => [f.path, f]))
    const before = get().scan
    // what was listed before this scan: a file in it was not just renamed (it may be a duplicate of one that was)
    const listed =
      previous !== undefined
        ? previous && new Set(previous.map((f) => f.path))
        : before.scannedAt !== null || before.files.length
          ? new Set(before.byPath.keys())
          : null
    set({
      scan: {
        files: result.files,
        byPath,
        status: 'idle',
        scannedAt: result.scannedAt,
        durationMs: result.durationMs,
        truncated: result.truncated,
        fromCache,
      },
    })
    const plan = planReconcile(get().index.files, result.files, listed)
    if (plan.renames.length || plan.stamps.length) get().maintain((d) => applyReconcile(d, plan, byPath))
    if (plan.renames.length) {
      const moved = new Map(plan.renames.map((r) => [r.from, r.to]))
      set((s) => ({
        renamed: { ...s.renamed, ...Object.fromEntries(moved) },
        local: {
          ...s.local,
          recent: s.local.recent.map((r) => (moved.has(r.path) ? { ...r, path: moved.get(r.path)! } : r)),
        },
      }))
      const first = plan.renames[0]!
      const hide = get().prefs.demoMode && !!get().index.files[first.to]?.private // never name a private file in Demo mode
      get().pushToast({
        kind: 'info',
        message:
          plan.renames.length === 1
            ? STORE_TOAST.renameFollowed(hide ? null : splitPath(first.to).name)
            : STORE_TOAST.renamesFollowed(plan.renames.length),
      })
    }
    set({ ambiguous: plan.ambiguous })
    return plan.renames
  },
  upsertScanFiles(files) {
    set((s) => {
      const byPath = new Map(s.scan.byPath)
      for (const f of files) byPath.set(f.path, f)
      const list = [...byPath.values()].sort((a, b) => comparePaths(a.path, b.path))
      return { scan: { ...s.scan, files: list, byPath } }
    })
  },
  setSave(patch) {
    set((s) => ({ save: { ...s.save, ...patch } }))
  },
  setExternalChange(externalChange) {
    set({ externalChange })
  },
  setActivity(activity) {
    if (activity !== get().activity) set({ activity })
  },
  recordOpened(path) {
    set((s) => ({
      local: {
        ...s.local,
        recent: [{ path, openedAt: Date.now() }, ...s.local.recent.filter((r) => r.path !== path)].slice(
          0,
          RECENT_LIMIT,
        ),
      },
    }))
  },
  setViewport(mapId, viewport) {
    set((s) => ({ local: { ...s.local, viewports: { ...s.local.viewports, [mapId]: viewport } } }))
  },
  setExpanded(key, open) {
    set((s) => ({ local: { ...s.local, expanded: { ...s.local.expanded, [key]: open } } }))
  },
})
