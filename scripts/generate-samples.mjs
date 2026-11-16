// scripts/generate-samples.mjs — writes the real course folder (Algorithms, Biology, HCI: 83 files) for the folder demo (R3, R4).
// Usage: npm run generate:samples -- [outDir] [--with-index]      default outDir: ./sample-data/School
import { runCli } from './lib/write-dataset.mjs'

await runCli({
  module: '/src/lib/sample/datasets/course.ts',
  exportName: 'courseDataset',
  defaultDir: 'sample-data/School',
})
