// scripts/generate-scale.mjs — writes the scale folder for R8 / R9 (PLAN D22): the 83 course files plus 500 generated ones = 583
// files; with --with-index also the .tou (starter maps + m_scale's 150 concepts in 6 units + m_fifty = 5 maps, 227 concepts).
// Usage: npm run generate:scale -- [outDir] [--with-index]        default outDir: ./sample-data/Scale
import { runCli } from './lib/write-dataset.mjs'

await runCli({
  module: '/src/lib/sample/datasets/scale.ts',
  exportName: 'scaleDataset',
  defaultDir: 'sample-data/Scale',
})
