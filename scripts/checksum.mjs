// scripts/checksum.mjs — R4 evidence from the terminal: file count + SHA-256 of every file in a folder, before and after linking.
// Usage:
//   npm run checksum -- <folder> --save before.json      take the "before" snapshot
//   npm run checksum -- <folder> --compare before.json   compare now with the snapshot; exit code 1 when anything differs
//   npm run checksum -- <folder>                         print count, bytes and digest only
// The digest equals the one the Lab page prints for the same folder (same listing rules, order and line format).
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { snapshotFolder } from './lib/walk-folder.mjs'

const args = process.argv.slice(2)
const flag = (name) => {
  const at = args.indexOf(name)
  return at === -1 ? null : (args[at + 1] ?? '')
}
const savePath = flag('--save')
const comparePath = flag('--compare')
const folder = args.find(
  (a, i) => !a.startsWith('--') && args[i - 1] !== '--save' && args[i - 1] !== '--compare',
)

if (!folder || savePath === '' || comparePath === '') {
  console.error('Usage: node scripts/checksum.mjs <folder> [--save <file.json> | --compare <file.json>]')
  process.exit(2)
}

const started = Date.now()
const now = await snapshotFolder(folder)
console.log(`folder   ${path.resolve(folder)}`)
console.log(`files    ${now.fileCount}`)
console.log(`bytes    ${now.totalBytes}`)
console.log(`digest   ${now.digest}`)
console.log(`time     ${Date.now() - started} ms`)

if (savePath) {
  await fs.writeFile(savePath, JSON.stringify(now, null, 2) + '\n')
  console.log(`saved    ${path.resolve(savePath)}`)
}

if (comparePath) {
  const before = JSON.parse(await fs.readFile(comparePath, 'utf8'))
  const added = Object.keys(now.hashes).filter((p) => !(p in before.hashes))
  const removed = Object.keys(before.hashes).filter((p) => !(p in now.hashes))
  const changed = Object.keys(now.hashes).filter(
    (p) => p in before.hashes && before.hashes[p] !== now.hashes[p],
  )
  const identical = before.digest === now.digest && before.fileCount === now.fileCount
  console.log(`before   ${before.fileCount} files, digest ${before.digest}`)
  for (const p of added) console.log(`  added    ${p}`)
  for (const p of removed) console.log(`  removed  ${p}`)
  for (const p of changed) console.log(`  changed  ${p}`)
  console.log(identical ? 'RESULT   identical: same files, same bytes, no copies made' : 'RESULT   DIFFERENT')
  process.exit(identical ? 0 : 1)
}
