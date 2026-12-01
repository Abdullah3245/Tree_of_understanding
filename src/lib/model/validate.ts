// src/lib/model/validate.ts — parse → migrate → sanitize (repair, never trust) and canonical serialisation of the .tou file.
import { normalizePath, comparePaths } from '@/lib/model/paths'
import {
  DEFAULT_RELATION,
  MAX_DESCRIPTION_LENGTH,
  MAX_LABEL_LENGTH,
  MAX_NAME_LENGTH,
  TOU_FORMAT,
  TOU_VERSION,
  type Concept,
  type ConceptEdge,
  type ConceptMap,
  type FileLink,
  type FileLock,
  type FileRecord,
  type MapShare,
  type TouIndex,
  type Unit,
} from '@/lib/model/types'

export type ParseResult =
  | { ok: true; index: TouIndex; repairs: string[]; migratedFrom: number | null }
  | { ok: false; reason: 'not-json' | 'not-tou' | 'newer-version'; message: string }

type Raw = Record<string, unknown>
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, max: number, fallback = ''): string =>
  (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '') || fallback
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const iso = (v: unknown, fallback: string): string =>
  typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : fallback
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

/** version N → N+1. Empty today; add `1: (doc) => ({ ...doc, version: 2, … })` when the schema changes. */
const MIGRATIONS: Record<number, (doc: Raw) => Raw> = {}

export function normalizeLabel(label: unknown): string {
  return str(label, MAX_LABEL_LENGTH, DEFAULT_RELATION)
}
export function isRecordEmpty(rec: FileRecord): boolean {
  return rec.links.length === 0 && !rec.starred && !rec.private && !rec.note && !rec.lock
}

/** Largest PBKDF2 iteration count accepted from a .tou file (a hostile value would freeze the tab on unlock). */
export const MAX_LOCK_ITERATIONS = 10_000_000
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/
const base64Bytes = (v: unknown): number => {
  if (typeof v !== 'string' || v.length % 4 !== 0 || !BASE64.test(v)) return -1
  try {
    return atob(v).length
  } catch {
    return -1
  }
}
/** A file lock as stored in the .tou, or null when it is malformed (then the lock is dropped and reported). */
export function sanitizeFileLock(v: unknown): FileLock | null {
  if (!isObj(v) || v.v !== 1) return null
  const iterations = v.iterations
  if (typeof iterations !== 'number' || !Number.isInteger(iterations)) return null
  if (iterations < 1 || iterations > MAX_LOCK_ITERATIONS) return null
  if (base64Bytes(v.salt) < 8 || base64Bytes(v.hash) !== 32) return null
  return { v: 1, salt: v.salt as string, hash: v.hash as string, iterations }
}
export function emptyIndex(workspaceName: string, now: Date = new Date()): TouIndex {
  const at = now.toISOString()
  return {
    format: TOU_FORMAT,
    version: TOU_VERSION,
    workspaceName,
    createdAt: at,
    updatedAt: at,
    maps: [],
    concepts: [],
    edges: [],
    units: [],
    files: {},
  }
}

export function parseTou(text: string, now: Date = new Date()): ParseResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    return { ok: false, reason: 'not-json', message: e instanceof Error ? e.message : 'Invalid JSON' }
  }
  if (
    !isObj(raw) ||
    raw.format !== TOU_FORMAT ||
    !Number.isInteger(raw.version) ||
    (raw.version as number) < 1
  )
    return {
      ok: false,
      reason: 'not-tou',
      message: 'Not a Tree of Understanding index (format/version missing).',
    }
  let version = raw.version as number
  if (version > TOU_VERSION)
    return {
      ok: false,
      reason: 'newer-version',
      message: `Index version ${version} is newer than this app (${TOU_VERSION}).`,
    }
  const migratedFrom = version < TOU_VERSION ? version : null
  let doc = raw
  while (version < TOU_VERSION) {
    const step = MIGRATIONS[version]
    if (!step) return { ok: false, reason: 'not-tou', message: `No migration from version ${version}.` }
    doc = step(doc)
    version++
  }
  const { index, repairs } = sanitizeIndex(doc, now)
  return { ok: true, index, repairs, migratedFrom }
}

/** Structural validation with repair: invalid items are dropped and reported, references are made consistent. Unknown keys are dropped. */
export function sanitizeIndex(doc: Raw, now: Date = new Date()): { index: TouIndex; repairs: string[] } {
  const repairs: string[] = []
  const at = now.toISOString()
  const seen = new Set<string>()
  const fresh = (id: unknown, what: string): id is string => {
    if (typeof id !== 'string' || !id || seen.has(id)) {
      repairs.push(`dropped ${what} with missing or duplicate id`)
      return false
    }
    seen.add(id)
    return true
  }

  const maps: ConceptMap[] = []
  for (const m of arr(doc.maps)) {
    if (!isObj(m) || !fresh(m.id, 'map')) continue
    const map: ConceptMap = {
      id: m.id,
      name: str(m.name, MAX_NAME_LENGTH, 'Untitled map'),
      description: str(m.description, MAX_DESCRIPTION_LENGTH),
      icon: str(m.icon, 40, 'Network'),
    }
    if (m.starred === true) map.starred = true
    if (isObj(m.share) && typeof m.share.token === 'string') {
      const s = m.share
      map.share = {
        enabled: s.enabled === true,
        audience: s.audience === 'class' ? 'class' : 'link',
        canEdit: s.canEdit === true,
        token: s.token as string,
      } satisfies MapShare
    }
    maps.push(map)
  }
  const mapIds = new Set(maps.map((m) => m.id))

  const units: Unit[] = []
  for (const u of arr(doc.units)) {
    if (!isObj(u) || !fresh(u.id, 'unit')) continue
    if (typeof u.mapId !== 'string' || !mapIds.has(u.mapId)) {
      repairs.push(`dropped unit ${u.id}: unknown map`)
      continue
    }
    units.push({
      id: u.id,
      mapId: u.mapId,
      name: str(u.name, MAX_NAME_LENGTH, 'Untitled unit'),
      collapsed: u.collapsed === true,
    })
  }
  const unitMap = new Map(units.map((u) => [u.id, u.mapId]))

  const concepts: Concept[] = []
  for (const c of arr(doc.concepts)) {
    if (!isObj(c) || !fresh(c.id, 'concept')) continue
    if (typeof c.mapId !== 'string' || !mapIds.has(c.mapId)) {
      repairs.push(`dropped concept ${c.id}: unknown map`)
      continue
    }
    const concept: Concept = {
      id: c.id,
      mapId: c.mapId,
      name: str(c.name, MAX_NAME_LENGTH, 'Untitled concept'),
      description: str(c.description, MAX_DESCRIPTION_LENGTH),
      x: Math.round(num(c.x)),
      y: Math.round(num(c.y)),
    }
    if (typeof c.unitId === 'string' && unitMap.get(c.unitId) === c.mapId) concept.unitId = c.unitId
    else if (c.unitId !== undefined) repairs.push(`cleared unit of concept ${c.id}`)
    concepts.push(concept)
  }
  const conceptMap = new Map(concepts.map((c) => [c.id, c.mapId]))

  const edges: ConceptEdge[] = []
  const pairs = new Set<string>()
  for (const e of arr(doc.edges)) {
    if (!isObj(e) || !fresh(e.id, 'edge')) continue
    const from = e.from,
      to = e.to
    const mapId = typeof from === 'string' ? conceptMap.get(from) : undefined
    if (
      typeof from !== 'string' ||
      typeof to !== 'string' ||
      from === to ||
      !mapId ||
      conceptMap.get(to) !== mapId
    ) {
      repairs.push(`dropped edge ${e.id}: invalid ends`)
      continue
    }
    const pair = from < to ? `${from}|${to}` : `${to}|${from}`
    if (pairs.has(pair)) {
      repairs.push(`dropped edge ${e.id}: duplicate pair`)
      continue
    }
    pairs.add(pair)
    edges.push({ id: e.id, mapId, from, to, label: normalizeLabel(e.label) })
  }

  const files: Record<string, FileRecord> = {}
  if (isObj(doc.files)) {
    for (const [key, r] of Object.entries(doc.files)) {
      let path = ''
      try {
        path = normalizePath(key)
      } catch {
        /* escapes the workspace */
      }
      if (!path || !isObj(r)) {
        repairs.push(`dropped file record ${key}`)
        continue
      }
      const rec: FileRecord = files[path] ?? {
        size: Math.max(0, num(r.size)),
        modified: num(r.modified),
        links: [],
      }
      for (const l of arr(r.links)) {
        if (!isObj(l) || typeof l.conceptId !== 'string' || !conceptMap.has(l.conceptId)) {
          repairs.push(`dropped link of ${path}: unknown concept`)
          continue
        }
        if (rec.links.some((x) => x.conceptId === l.conceptId)) continue
        rec.links.push({
          conceptId: l.conceptId,
          label: normalizeLabel(l.label),
          createdAt: iso(l.createdAt, at),
        } satisfies FileLink)
      }
      if (r.starred === true) rec.starred = true
      if (r.private === true) rec.private = true
      if (r.note === true) rec.note = true
      if (r.lock !== undefined && !rec.lock) {
        const lock = sanitizeFileLock(r.lock)
        if (lock) rec.lock = lock
        else repairs.push(`dropped invalid lock of ${path}`)
      }
      if (isRecordEmpty(rec)) continue
      files[path] = rec
    }
  }
  const index: TouIndex = {
    format: TOU_FORMAT,
    version: TOU_VERSION,
    workspaceName: str(doc.workspaceName, MAX_NAME_LENGTH, 'Workspace'),
    createdAt: iso(doc.createdAt, at),
    updatedAt: iso(doc.updatedAt, at),
    maps,
    concepts,
    edges,
    units,
    files,
  }
  return { index, repairs }
}

/** Canonical text of the .tou file: fixed key order, `files` keys sorted, false flags and empty records omitted, 2-space JSON, trailing newline. */
export function serializeIndex(index: TouIndex): string {
  const files: Record<string, FileRecord> = {}
  for (const path of Object.keys(index.files).sort(comparePaths)) {
    const r = index.files[path]!
    if (isRecordEmpty(r)) continue
    const out: FileRecord = {
      size: r.size,
      modified: r.modified,
      links: r.links.map((l) => ({ conceptId: l.conceptId, label: l.label, createdAt: l.createdAt })),
    }
    if (r.starred) out.starred = true
    if (r.private) out.private = true
    if (r.note) out.note = true
    if (r.lock) out.lock = { v: 1, salt: r.lock.salt, hash: r.lock.hash, iterations: r.lock.iterations }
    files[path] = out
  }
  const doc: TouIndex = {
    format: TOU_FORMAT,
    version: TOU_VERSION,
    workspaceName: index.workspaceName,
    createdAt: index.createdAt,
    updatedAt: index.updatedAt,
    maps: index.maps.map((m) => ({
      id: m.id,
      name: m.name,
      description: m.description,
      icon: m.icon,
      ...(m.starred ? { starred: true } : {}),
      ...(m.share ? { share: m.share } : {}),
    })),
    concepts: index.concepts.map((c) => ({
      id: c.id,
      mapId: c.mapId,
      name: c.name,
      description: c.description,
      x: c.x,
      y: c.y,
      ...(c.unitId ? { unitId: c.unitId } : {}),
    })),
    edges: index.edges.map((e) => ({ id: e.id, mapId: e.mapId, from: e.from, to: e.to, label: e.label })),
    units: index.units.map((u) => ({ id: u.id, mapId: u.mapId, name: u.name, collapsed: u.collapsed })),
    files,
  }
  return JSON.stringify(doc, null, 2) + '\n'
}
