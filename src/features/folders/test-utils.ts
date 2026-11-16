// src/features/folders/test-utils.ts — test-only helper (imported by *.test.ts[x] files of home and folders, never by
// the app): hydrates a store with the bundled course sample, exactly as the workspace controller does on first run.
import { createSampleProvider } from '@/lib/fs/sampleProvider'
import { DEFAULT_PREFERENCES, type Preferences, type WorkspaceLocal } from '@/lib/model/types'
import { courseDataset } from '@/lib/sample/datasets/course'
import { type AppStore } from '@/lib/store'
import { T0 } from '@/test/fixtures'

export async function hydrateCourse(
  store: AppStore,
  opts: { prefs?: Partial<Preferences>; local?: WorkspaceLocal } = {},
): Promise<void> {
  const provider = createSampleProvider(courseDataset, {
    anchor: T0,
    imports: { list: async () => [], put: async () => undefined },
  })
  const scan = await provider.scan()
  store.getState().hydrate({
    source: provider.source,
    index: courseDataset.buildIndex(scan.files),
    scan,
    local: opts.local ?? courseDataset.initialLocal?.(T0) ?? { recent: [], viewports: {}, expanded: {} },
    prefs: { ...DEFAULT_PREFERENCES, ...opts.prefs },
    connection: 'connected',
  })
}
