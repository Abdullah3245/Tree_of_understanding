// src/features/linking/test-utils.ts — test-only helper for the W2 panel tests (never imported by the app): hydrates the
// app store with the bundled course sample, exactly as the workspace controller does on first run, and returns the
// sample provider so a test can read real file bytes.
import { createSampleProvider } from '@/lib/fs/sampleProvider'
import { DEFAULT_PREFERENCES, type Preferences } from '@/lib/model/types'
import { courseDataset } from '@/lib/sample/datasets/course'
import { useAppStore } from '@/lib/store'
import { T0 } from '@/test/fixtures'

export async function hydrateSample(prefs: Partial<Preferences> = {}) {
  const provider = createSampleProvider(courseDataset, {
    anchor: T0,
    imports: { list: async () => [], put: async () => undefined },
  })
  const scan = await provider.scan()
  useAppStore.getState().hydrate({
    source: provider.source,
    index: courseDataset.buildIndex(scan.files),
    scan,
    local: courseDataset.initialLocal?.(T0) ?? { recent: [], viewports: {}, expanded: {} },
    prefs: { ...DEFAULT_PREFERENCES, ...prefs },
    connection: 'connected',
  })
  useAppStore.setState({ linking: null, pendingLink: null, lastLinked: null, readOnly: false })
  return provider
}
