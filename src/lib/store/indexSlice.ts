// src/lib/store/indexSlice.ts — the index document, its undo history and every document action.
import { produce } from 'immer'
import { TOAST } from '@/lib/copy'
import { applyReconcile, planReconcile } from '@/lib/fs/reconcile'
import { newId, newToken } from '@/lib/model/ids'
import {
  DEFAULT_RELATION,
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  type FilePath,
  type Id,
  type TouIndex,
} from '@/lib/model/types'
import { emptyIndex, isRecordEmpty, normalizeLabel } from '@/lib/model/validate'
import { splitPath } from '@/lib/model/paths'
import { HISTORY_LABEL as L, STORE_TOAST } from '@/lib/store/messages'
import {
  COALESCE_MS,
  HISTORY_LIMIT,
  type AppSlice,
  type CommitOptions,
  type HistoryEntry,
  type IndexSlice,
} from '@/lib/store/types'

let nextHistoryId = 1
const clean = (s: string | undefined, max: number, fallback = '') =>
  (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max) || fallback
const nowIso = () => new Date().toISOString()

export const createIndexSlice: AppSlice<IndexSlice> = (set, get) => {
  /** A snapshot restored by undo/redo may predate an outside rename: re-apply rename detection against the current scan. */
  const settle = (index: TouIndex): TouIndex => {
    const { scan, renamed } = get()
    // renames this session already followed are replayed exactly (a look-alike duplicate can never win here) …
    const known: Array<{ from: FilePath; to: FilePath }> = []
    for (const from of Object.keys(index.files)) {
      if (scan.byPath.has(from)) continue
      let to = renamed[from]
      for (let hops = 0; to && !scan.byPath.has(to) && hops < 16; hops++) to = renamed[to]
      if (to && scan.byPath.has(to) && !index.files[to]) known.push({ from, to })
    }
    const replayed = known.length
      ? produce(index, (d) =>
          applyReconcile(d, { renames: known, stamps: [], missing: [], ambiguous: {} }, scan.byPath),
        )
      : index
    // … and anything else goes through the usual, unambiguous-only detection
    const plan = planReconcile(replayed.files, scan.files)
    return plan.renames.length || plan.stamps.length
      ? produce(replayed, (d) => applyReconcile(d, plan, scan.byPath))
      : replayed
  }
  /** There is never more than one history toast: a new one replaces the old one. */
  const historyToast = (message: string, action: 'undo' | 'redo', historyId: number) => {
    set((s) => ({ toasts: s.toasts.filter((t) => !t.action) }))
    get().pushToast({ kind: action === 'undo' ? 'success' : 'info', message, action, historyId })
  }
  const pushEntry = (past: HistoryEntry[], entry: HistoryEntry) => [...past, entry].slice(-HISTORY_LIMIT)
  const concept = (id: Id) => get().index.concepts.find((c) => c.id === id)
  const flag = (path: FilePath, key: 'starred' | 'private' | 'note', value: boolean, label: string) => {
    const file = get().scan.byPath.get(path)
    get().commit(
      label,
      (d) => {
        const rec =
          d.files[path] ??
          (file && value
            ? (d.files[path] = { size: file.size, modified: file.modified, links: [] })
            : undefined)
        if (!rec) return
        if (value) rec[key] = true
        else delete rec[key]
        if (isRecordEmpty(rec)) delete d.files[path]
      },
      { toast: false },
    )
  }

  return {
    index: emptyIndex('Workspace'),
    past: [],
    future: [],
    rev: 0,

    commit(label, recipe, opts: CommitOptions = {}) {
      if (get().readOnly) {
        get().pushToast({ kind: 'info', message: STORE_TOAST.readOnly })
        return false
      }
      const prev = get().index
      const produced = produce(prev, recipe)
      if (produced === prev) return false // nothing changed → no history entry, no toast, no save
      const index = { ...produced, updatedAt: nowIso() }
      const at = Date.now()
      const tail = get().past.at(-1)
      const coalesce =
        !!opts.coalesceKey && tail?.coalesceKey === opts.coalesceKey && at - tail.at < COALESCE_MS
      const entry: HistoryEntry = coalesce
        ? { ...tail!, at }
        : {
            id: nextHistoryId++,
            label,
            index: prev,
            at,
            ...(opts.coalesceKey ? { coalesceKey: opts.coalesceKey } : {}),
          }
      set((s) => ({
        index,
        rev: s.rev + 1,
        future: [],
        past: coalesce ? [...s.past.slice(0, -1), entry] : pushEntry(s.past, entry),
      }))
      if (opts.toast !== false) historyToast(opts.toast ?? label, 'undo', entry.id)
      return true
    },
    maintain(recipe) {
      if (get().readOnly) return false
      const prev = get().index
      const produced = produce(prev, recipe)
      if (produced === prev) return false
      set((s) => ({ index: { ...produced, updatedAt: nowIso() }, rev: s.rev + 1 }))
      return true
    },
    loadIndex(index) {
      set((s) => ({
        index,
        past: [],
        future: [],
        rev: s.rev + 1,
        lastLinked: null,
        toasts: s.toasts.filter((t) => !t.action),
      }))
    },
    replaceIndex(label, index, opts: CommitOptions = {}) {
      if (get().readOnly) return
      const entry: HistoryEntry = { id: nextHistoryId++, label, index: get().index, at: Date.now() }
      set((s) => ({
        index: { ...index, updatedAt: nowIso() },
        rev: s.rev + 1,
        future: [],
        past: pushEntry(s.past, entry),
      }))
      if (opts.toast !== false) historyToast(opts.toast ?? label, 'undo', entry.id)
    },
    undo() {
      const entry = get().past.at(-1)
      if (!entry || get().readOnly) return false
      const current = get().index
      set((s) => ({
        index: { ...settle(entry.index), updatedAt: nowIso() },
        rev: s.rev + 1,
        past: s.past.slice(0, -1),
        future: [...s.future, { ...entry, index: current }],
        lastLinked: null,
      }))
      historyToast(TOAST.undone, 'redo', entry.id)
      return true
    },
    redo() {
      const entry = get().future.at(-1)
      if (!entry || get().readOnly) return false
      const current = get().index
      set((s) => ({
        index: { ...settle(entry.index), updatedAt: nowIso() },
        rev: s.rev + 1,
        future: s.future.slice(0, -1),
        past: [...s.past, { ...entry, index: current }],
        lastLinked: null,
      }))
      historyToast(TOAST.redone, 'undo', entry.id)
      return true
    },

    createMap({ name, description, icon }) {
      const id = newId('m')
      const done = get().commit(
        L.createMap,
        (d) => {
          d.maps.push({
            id,
            name: clean(name, MAX_NAME_LENGTH, 'Untitled map'),
            description: clean(description, MAX_DESCRIPTION_LENGTH),
            icon: icon ?? 'Network',
          })
        },
        { toast: TOAST.mapCreated },
      )
      return done ? id : null
    },
    updateMap(id, patch) {
      get().commit(
        L.editMap,
        (d) => {
          const m = d.maps.find((x) => x.id === id)
          if (!m) return
          if (patch.name !== undefined) m.name = clean(patch.name, MAX_NAME_LENGTH, m.name)
          if (patch.description !== undefined)
            m.description = clean(patch.description, MAX_DESCRIPTION_LENGTH)
          if (patch.icon !== undefined) m.icon = patch.icon
        },
        { toast: false, coalesceKey: `map:${id}` },
      )
    },
    deleteMap(id) {
      const name = get().index.maps.find((m) => m.id === id)?.name ?? 'map'
      get().commit(
        L.deleteMap,
        (d) => {
          const gone = new Set(d.concepts.filter((c) => c.mapId === id).map((c) => c.id))
          d.maps = d.maps.filter((m) => m.id !== id)
          d.concepts = d.concepts.filter((c) => c.mapId !== id)
          d.edges = d.edges.filter((e) => e.mapId !== id)
          d.units = d.units.filter((u) => u.mapId !== id)
          for (const [path, rec] of Object.entries(d.files)) {
            if (!rec.links.some((l) => gone.has(l.conceptId))) continue
            rec.links = rec.links.filter((l) => !gone.has(l.conceptId))
            if (isRecordEmpty(rec)) delete d.files[path]
          }
        },
        { toast: STORE_TOAST.mapDeleted(name) },
      )
    },
    toggleMapStar(id) {
      get().commit(
        L.starMap,
        (d) => {
          const m = d.maps.find((x) => x.id === id)
          if (!m) return
          if (m.starred) delete m.starred
          else m.starred = true
        },
        { toast: false },
      )
    },
    setMapShare(id, patch) {
      get().commit(
        L.shareMap,
        (d) => {
          const m = d.maps.find((x) => x.id === id)
          if (m)
            m.share = {
              enabled: false,
              audience: 'link',
              canEdit: false,
              token: newToken(),
              ...m.share,
              ...patch,
            }
        },
        { toast: false, coalesceKey: `share:${id}` },
      )
    },

    createConcept({ mapId, name, description, x, y, unitId }) {
      const id = newId('c')
      const done = get().commit(
        L.createConcept,
        (d) => {
          if (!d.maps.some((m) => m.id === mapId)) return
          const unit = unitId ? d.units.find((u) => u.id === unitId && u.mapId === mapId) : undefined
          d.concepts.push({
            id,
            mapId,
            name: clean(name, MAX_NAME_LENGTH, 'Untitled concept'),
            description: clean(description, MAX_DESCRIPTION_LENGTH),
            x: Math.round(x),
            y: Math.round(y),
            ...(unit ? { unitId: unit.id } : {}),
          })
        },
        { toast: TOAST.conceptCreated },
      )
      return done ? id : null
    },
    updateConcept(id, patch) {
      get().commit(
        L.editConcept,
        (d) => {
          const c = d.concepts.find((x) => x.id === id)
          if (!c) return
          if (patch.name !== undefined) c.name = clean(patch.name, MAX_NAME_LENGTH, c.name)
          if (patch.description !== undefined)
            c.description = clean(patch.description, MAX_DESCRIPTION_LENGTH)
        },
        { toast: false, coalesceKey: `concept:${id}` },
      )
    },
    deleteConcept(id) {
      const name = concept(id)?.name ?? 'concept'
      get().commit(
        L.deleteConcept,
        (d) => {
          d.concepts = d.concepts.filter((c) => c.id !== id)
          d.edges = d.edges.filter((e) => e.from !== id && e.to !== id)
          for (const [path, rec] of Object.entries(d.files)) {
            if (!rec.links.some((l) => l.conceptId === id)) continue
            rec.links = rec.links.filter((l) => l.conceptId !== id)
            if (isRecordEmpty(rec)) delete d.files[path]
          }
        },
        { toast: STORE_TOAST.conceptDeleted(name) },
      )
    },
    moveConcept(id, x, y) {
      get().moveConcepts([{ id, x, y }])
    },
    moveConcepts(moves) {
      get().commit(
        L.moveConcept,
        (d) => {
          for (const m of moves) {
            const c = d.concepts.find((x) => x.id === m.id)
            const x = Math.round(m.x)
            const y = Math.round(m.y)
            if (c && (c.x !== x || c.y !== y)) {
              c.x = x
              c.y = y
            }
          }
        },
        { toast: false, coalesceKey: moves.length === 1 ? `move:${moves[0]!.id}` : 'move:many' },
      )
    },

    createEdge({ from, to, label }) {
      const a = concept(from)
      const b = concept(to)
      if (!a || !b || from === to || a.mapId !== b.mapId) return null
      const joined = get().index.edges.some(
        (e) => (e.from === from && e.to === to) || (e.from === to && e.to === from),
      )
      if (joined) {
        get().pushToast({ kind: 'info', message: TOAST.alreadyConnected })
        return null
      }
      const id = newId('e')
      const done = get().commit(
        L.createEdge,
        (d) => {
          d.edges.push({ id, mapId: a.mapId, from, to, label: normalizeLabel(label) })
        },
        { toast: TOAST.conceptsConnected },
      )
      return done ? id : null
    },
    updateEdge(id, patch) {
      get().commit(
        L.editEdge,
        (d) => {
          const e = d.edges.find((x) => x.id === id)
          const label = normalizeLabel(patch.label)
          if (e && e.label !== label) e.label = label
        },
        { toast: TOAST.relationshipUpdated },
      )
    },
    reverseEdge(id) {
      get().commit(
        L.reverseEdge,
        (d) => {
          const e = d.edges.find((x) => x.id === id)
          if (e) [e.from, e.to] = [e.to, e.from]
        },
        { toast: STORE_TOAST.edgeReversed },
      )
    },
    deleteEdge(id) {
      get().commit(
        L.deleteEdge,
        (d) => {
          if (d.edges.some((e) => e.id === id)) d.edges = d.edges.filter((e) => e.id !== id)
        },
        { toast: TOAST.connectionRemoved },
      )
    },

    createUnit({ mapId, name, conceptIds }) {
      const id = newId('u')
      const done = get().commit(
        L.createUnit,
        (d) => {
          if (!d.maps.some((m) => m.id === mapId)) return
          d.units.push({ id, mapId, name: clean(name, MAX_NAME_LENGTH, 'Untitled unit'), collapsed: false })
          for (const c of d.concepts) if (c.mapId === mapId && conceptIds?.includes(c.id)) c.unitId = id
        },
        { toast: STORE_TOAST.unitCreated },
      )
      return done ? id : null
    },
    renameUnit(id, name) {
      get().commit(
        L.renameUnit,
        (d) => {
          const u = d.units.find((x) => x.id === id)
          if (u) u.name = clean(name, MAX_NAME_LENGTH, u.name)
        },
        { toast: false, coalesceKey: `unit:${id}` },
      )
    },
    deleteUnit(id) {
      get().commit(
        L.deleteUnit,
        (d) => {
          if (!d.units.some((u) => u.id === id)) return
          d.units = d.units.filter((u) => u.id !== id)
          for (const c of d.concepts) if (c.unitId === id) delete c.unitId
        },
        { toast: STORE_TOAST.unitDeleted },
      )
    },
    assignUnit(conceptIds, unitId) {
      get().commit(
        L.assignUnit,
        (d) => {
          const unit = unitId ? d.units.find((u) => u.id === unitId) : undefined
          for (const c of d.concepts) {
            if (!conceptIds.includes(c.id)) continue
            if (unit && unit.mapId === c.mapId) {
              if (c.unitId !== unit.id) c.unitId = unit.id
            } else if (!unitId && c.unitId) delete c.unitId
          }
        },
        { toast: false },
      )
    },
    setUnitCollapsed(id, collapsed) {
      get().commit(
        collapsed ? L.collapseUnit : L.expandUnit,
        (d) => {
          const u = d.units.find((x) => x.id === id)
          if (u && u.collapsed !== collapsed) u.collapsed = collapsed
        },
        { toast: false },
      )
    },
    setAllUnitsCollapsed(mapId, collapsed, exceptUnitId) {
      get().commit(
        collapsed ? L.collapseUnits : L.expandUnits,
        (d) => {
          for (const u of d.units) {
            if (u.mapId !== mapId) continue
            const want = u.id === exceptUnitId ? !collapsed : collapsed
            if (u.collapsed !== want) u.collapsed = want
          }
        },
        { toast: false },
      )
    },

    linkFile(path, conceptId, label) {
      return get().linkFiles([path], conceptId, label) === 1
    },
    linkFiles(paths, conceptId, label) {
      const target = concept(conceptId)
      if (!target) return 0
      const { index, scan } = get()
      const fresh = [...new Set(paths)].filter(
        (p) =>
          !index.files[p]?.links.some((l) => l.conceptId === conceptId) &&
          (scan.byPath.has(p) || !!index.files[p]),
      )
      if (!fresh.length) {
        get().pushToast({ kind: 'info', message: TOAST.alreadyLinked })
        return 0
      }
      const createdAt = nowIso()
      const total = (index.files[fresh[0]!]?.links.length ?? 0) + 1
      const done = get().commit(
        L.linkFile,
        (d) => {
          for (const p of fresh) {
            const file = scan.byPath.get(p)
            const rec = d.files[p] ?? (d.files[p] = { size: file!.size, modified: file!.modified, links: [] })
            rec.links.push({ conceptId, label: normalizeLabel(label ?? DEFAULT_RELATION), createdAt })
          }
        },
        {
          toast:
            fresh.length === 1
              ? TOAST.linked(target.name, total)
              : STORE_TOAST.linkedMany(fresh.length, target.name),
        },
      )
      return done ? fresh.length : 0
    },
    unlinkFile(path, conceptId) {
      get().commit(
        L.unlinkFile,
        (d) => {
          const rec = d.files[path]
          if (!rec || !rec.links.some((l) => l.conceptId === conceptId)) return
          rec.links = rec.links.filter((l) => l.conceptId !== conceptId)
          if (isRecordEmpty(rec)) delete d.files[path]
        },
        { toast: TOAST.unlinked },
      )
    },
    setLinkLabel(path, conceptId, label) {
      get().commit(
        L.editLink,
        (d) => {
          const link = d.files[path]?.links.find((x) => x.conceptId === conceptId)
          const next = normalizeLabel(label)
          if (link && link.label !== next) link.label = next
        },
        { toast: TOAST.relationshipUpdated },
      )
    },
    toggleFileStar(path) {
      flag(path, 'starred', !get().index.files[path]?.starred, L.starFile)
    },
    setFilePrivate(path, value) {
      flag(path, 'private', value, value ? L.privateFile : L.publicFile)
    },
    setFileNote(path, value) {
      flag(path, 'note', value, value ? L.noteFile : L.plainFile)
    },
    setFileLock(path, lock) {
      const file = get().scan.byPath.get(path)
      const hide = get().prefs.demoMode && !!get().index.files[path]?.private
      const name = hide ? null : splitPath(path).name
      const done = get().commit(
        lock ? L.lockFile : L.removeFileLock,
        (d) => {
          const rec =
            d.files[path] ??
            (file && lock
              ? (d.files[path] = { size: file.size, modified: file.modified, links: [] })
              : undefined)
          if (!rec || (!lock && !rec.lock)) return
          if (lock) rec.lock = { v: 1, salt: lock.salt, hash: lock.hash, iterations: lock.iterations }
          else delete rec.lock
          if (isRecordEmpty(rec)) delete d.files[path]
        },
        { toast: lock ? STORE_TOAST.fileLocked(name) : STORE_TOAST.fileLockRemoved(name) },
      )
      // A new lock starts locked; a removed one leaves nothing to remember.
      if (done) get().setFileUnlocked(path, false)
      return done
    },
    relinkFile(from, to) {
      const file = get().scan.byPath.get(to)
      if (!file) return
      const hide = get().prefs.demoMode && !!get().index.files[from]?.private
      get().commit(
        L.relinkFile,
        (d) => {
          const rec = d.files[from]
          if (!rec) return
          const target = d.files[to]
          if (target) {
            for (const l of rec.links)
              if (!target.links.some((x) => x.conceptId === l.conceptId)) target.links.push(l)
            if (rec.starred) target.starred = true
            if (rec.private) target.private = true
            if (rec.note) target.note = true
            if (rec.lock && !target.lock) target.lock = rec.lock
          } else d.files[to] = { ...rec, size: file.size, modified: file.modified }
          delete d.files[from]
        },
        { toast: STORE_TOAST.relinked(hide ? null : file.name) },
      )
    },
    forgetFile(path) {
      get().commit(
        L.forgetFile,
        (d) => {
          if (d.files[path]) delete d.files[path]
        },
        { toast: STORE_TOAST.forgotten },
      )
    },
  }
}
