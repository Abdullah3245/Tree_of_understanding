// e2e/global-setup.ts — makes sure the generated folders the specs read from disk exist (they are git-ignored):
//   sample-data/School  83 course files         (seeded into OPFS by folder.spec.ts, dropped from "Finder" by linking.spec.ts)
//   sample-data/Scale   500 files + .tou index  (seeded into OPFS by folder.spec.ts)
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')

export default function globalSetup(): void {
  const wanted: Array<[script: string, folder: string, extra: string[]]> = [
    ['generate-samples.mjs', 'School', []],
    ['generate-scale.mjs', 'Scale', ['--with-index']],
  ]
  for (const [script, folder, extra] of wanted) {
    const out = path.join(root, 'sample-data', folder)
    if (existsSync(path.join(out, '.tou-sample-data'))) continue
    execFileSync(process.execPath, [path.join(root, 'scripts', script), out, ...extra], {
      cwd: root,
      stdio: 'inherit',
    })
  }
}
