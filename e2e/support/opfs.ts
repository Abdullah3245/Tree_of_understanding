// e2e/support/opfs.ts — exercises the REAL folder provider without the native picker.
// The picker cannot be driven by automation, so `window.showDirectoryPicker` is replaced by a function that returns a
// directory of the origin-private file system (OPFS). OPFS handles are genuine FileSystemDirectoryHandles: entries(),
// getFile(), createWritable(), resolve(), move(), FileSystemObserver, IndexedDB structured clone and a permanently
// granted permission all behave as with a picked folder, so scan, .tou writes, reload and rename detection are real.
import fs from 'node:fs/promises'
import path from 'node:path'
import type { Page } from '@playwright/test'

export const OPFS_DIR = 'School'
const BATCH_BYTES = 4 * 1024 * 1024

/** Call BEFORE page.goto(): every later navigation and reload of this page gets the stub. */
export async function stubFolderPicker(page: Page, dirName = OPFS_DIR): Promise<void> {
  await page.addInitScript((name) => {
    window.showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true })
  }, dirName)
}

async function listDisk(root: string): Promise<Array<{ rel: string; abs: string }>> {
  const out: Array<{ rel: string; abs: string }> = []
  async function walk(dir: string, prefix: string): Promise<void> {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue
      const abs = path.join(dir, entry.name)
      if (entry.isDirectory()) await walk(abs, `${prefix}${entry.name}/`)
      else if (entry.isFile()) out.push({ rel: (prefix + entry.name).normalize('NFC'), abs })
    }
  }
  await walk(root, '')
  return out.sort((a, b) => a.rel.localeCompare(b.rel))
}

/**
 * Copies a folder from disk (for example sample-data/School) into OPFS with the same relative paths and bytes.
 * The page must already be on the app's origin. Returns the number of files written.
 * `include` filters relative paths (default: everything except the .tou index, so the app creates its own).
 */
export async function seedOpfsFromDisk(
  page: Page,
  diskDir: string,
  options: { dirName?: string; include?: (rel: string) => boolean } = {},
): Promise<number> {
  const dirName = options.dirName ?? OPFS_DIR
  const include = options.include ?? ((rel: string) => !rel.endsWith('.tou'))
  const files = (await listDisk(diskDir)).filter((f) => include(f.rel))
  await page.evaluate(async (name) => {
    const root = await navigator.storage.getDirectory()
    await root.removeEntry(name, { recursive: true }).catch(() => undefined)
    await root.getDirectoryHandle(name, { create: true })
  }, dirName)
  let batch: Array<{ rel: string; base64: string }> = []
  let bytes = 0
  const flush = async () => {
    if (batch.length === 0) return
    await page.evaluate(
      async ({ name, items }) => {
        const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(name)
        for (const item of items) {
          const parts = item.rel.split('/')
          let dir = root
          for (const segment of parts.slice(0, -1))
            dir = await dir.getDirectoryHandle(segment, { create: true })
          const handle = await dir.getFileHandle(parts[parts.length - 1]!, { create: true })
          const writable = await handle.createWritable()
          await writable.write(Uint8Array.from(atob(item.base64), (c) => c.charCodeAt(0)))
          await writable.close()
        }
      },
      { name: dirName, items: batch },
    )
    batch = []
    bytes = 0
  }
  for (const f of files) {
    const data = await fs.readFile(f.abs)
    batch.push({ rel: f.rel, base64: data.toString('base64') })
    bytes += data.length
    if (bytes >= BATCH_BYTES) await flush()
  }
  await flush()
  return files.length
}

export interface OpfsEntry {
  path: string
  size: number
  sha256: string
}

/** Independent listing of the OPFS folder (not the app's scan): every file with size and SHA-256, sorted by path. */
export async function listOpfs(page: Page, dirName = OPFS_DIR): Promise<OpfsEntry[]> {
  return page.evaluate(async (name) => {
    const out: Array<{ path: string; size: number; sha256: string }> = []
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(name)
    async function walk(dir: FileSystemDirectoryHandle, prefix: string): Promise<void> {
      for await (const [entryName, handle] of dir.entries()) {
        if (handle.kind === 'directory') await walk(handle, `${prefix}${entryName}/`)
        else {
          const file = await handle.getFile()
          const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
          const sha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
          out.push({ path: prefix + entryName, size: file.size, sha256 })
        }
      }
    }
    await walk(root, '')
    return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  }, dirName)
}

/** Text of one OPFS file, or null when it does not exist (used to read tree-of-understanding.tou). */
export async function readOpfsText(page: Page, rel: string, dirName = OPFS_DIR): Promise<string | null> {
  return page.evaluate(
    async ({ name, relPath }) => {
      try {
        const parts = relPath.split('/')
        let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(name)
        for (const segment of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(segment)
        return await (await (await dir.getFileHandle(parts[parts.length - 1]!)).getFile()).text()
      } catch {
        return null
      }
    },
    { name: dirName, relPath: rel },
  )
}

/**
 * The OS-side twin of an OPFS file, for "drag a file of the picked folder in from Finder".
 * In a real folder the Finder file IS the workspace file. Here the workspace lives in OPFS, so the disk file is only a
 * byte copy, and OPFS stamps every written file with the time of the write: neither `root.resolve(handle)` nor the
 * plan 20 fingerprint (name + size + lastModified) can recognise it. This writes the same bytes to
 * `<outDir>/<name>` and sets its modified time to the OPFS file's, so the dropped File has the fingerprint of the file
 * in the folder, as it does on a real disk. Returns the absolute path to drop.
 */
export async function osTwinOfOpfsFile(
  page: Page,
  rel: string,
  outDir: string,
  dirName = OPFS_DIR,
): Promise<string> {
  const stamp = await page.evaluate(
    async ({ name, relPath }) => {
      const parts = relPath.split('/')
      let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(name)
      for (const segment of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(segment)
      const file = await (await dir.getFileHandle(parts[parts.length - 1]!)).getFile()
      return {
        modified: file.lastModified,
        base64: btoa(String.fromCharCode(...new Uint8Array(await file.arrayBuffer()))),
      }
    },
    { name: dirName, relPath: rel },
  )
  const target = path.join(outDir, rel.split('/').at(-1)!)
  await fs.mkdir(outDir, { recursive: true })
  await fs.writeFile(target, Buffer.from(stamp.base64, 'base64'))
  // seconds as a float: ms / 1000 is often a hair below the intended millisecond once stored as nanoseconds, and
  // Chrome floors to whole ms (File.lastModified one ms early, fingerprint missed). A quarter-ms offset lands inside it.
  const when = (stamp.modified + 0.25) / 1000
  await fs.utimes(target, when, when)
  return target
}

/** Renames a file "outside the app" (same folder, new name; bytes and modified date are kept). */
export async function renameInOpfs(
  page: Page,
  rel: string,
  newName: string,
  dirName = OPFS_DIR,
): Promise<void> {
  await page.evaluate(
    async ({ name, relPath, to }) => {
      const parts = relPath.split('/')
      let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(name)
      for (const segment of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(segment)
      const handle = await dir.getFileHandle(parts[parts.length - 1]!)
      await (handle as FileSystemFileHandle & { move(newName: string): Promise<void> }).move(to)
    },
    { name: dirName, relPath: rel, to: newName },
  )
}
