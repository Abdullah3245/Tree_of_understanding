# Tree of Understanding

Tree of Understanding helps a student organise and find study material through connected concepts instead of
folders. Each subject is a **map** of **concepts** joined by labelled **relationships** ("part of", "requires",
"example of", "similar to", "used for"). A **file** lives once in the student's own folder and can be **linked to
many concepts, never copied**; the same knowledge is also browsable as a **Folders** view built from the map. Search
reads what the files say, suggests a concept for files that have none yet, and everything stays on this computer:
the only network requests are the two Google Fonts hosts.

The app is the Figma prototype made real: a real data model, real local files, real search, smooth motion, and the
brand palette `#5289AD #ACBCBF #243C4C #F4FCFB #698696` with Fjalla One and Cantarell.

## Quick start

You need **Node 22** (`.nvmrc`; `nvm use` picks it up) and desktop **Chrome or Edge**.

```bash
npm install
npm run dev          # http://localhost:5173
```

The first visit opens the **sample workspace** (three starter maps: Algorithms, Biology, HCI, 83 course files), so
everything works before you pick anything. "Open a folder" maps your own course folder; it needs Chrome or Edge,
because it uses the File System Access API. Safari and Firefox open the sample workspace read-only.

## Try the Jimmy flow

The six steps of the team's user flow, with the exact clicks:

1. **Open a map.** On Home, click **Algorithms**. Eight concepts, labelled arrows.
2. **Focus on BFS.** Click **BFS** on the map. BFS, Graph Theory and Shortest Paths stay; the rest fades. The side
   panel lists BFS's four files. Change **Focus depth** to 2 hops or Whole map.
3. **Read the note.** Click **BFS_shortest_paths.pdf** in the panel. The preview shows the file's own text.
4. **Connect another idea.** Click **Link to another concept**, then **Dijkstra** on the map (or press Tab until it is
   focused, then Enter). Keep "related to" and click **Create connection**. The toast reads "Linked to Dijkstra · one
   file, 3 concepts". Nothing was copied.
5. **Check the connection.** Click Dijkstra: the file is listed. Switch to **Folders**: the file sits under BFS,
   Shortest Paths and Dijkstra. Press ⌘Z (Ctrl+Z) to undo, ⇧⌘Z to redo.
6. **Find material quickly.** Press ⌘K and type `priority queue`: Lecture 9 — Dijkstra is among the first results. In All files, try
   `type:pdf concept:BFS`. On a big map, **Cluster concepts** folds each unit into one bubble.

## Test data

```bash
npm run generate:samples                              # sample-data/School: the 83 course files
npm run generate:scale -- sample-data/Scale --with-index   # sample-data/Scale: 583 files + a .tou index
npm run verify:data                                   # checks both folders byte by byte
```

Open `sample-data/School` with **Open a folder** (if Chrome refuses a folder directly inside Documents or Downloads,
pick a folder one level deeper). Without touching the disk, **Lab → Load scale data set** opens the same 583-file
workspace virtually (maps `m_scale`, 150 concepts in 6 units, and `m_fifty`, 50 concepts and 80 relationships).
`sample-data/` is git-ignored.

## Scripts

| Script                     | What it does                                                                                    |
| -------------------------- | ----------------------------------------------------------------------------------------------- |
| `npm run dev`              | Vite dev server on http://localhost:5173                                                        |
| `npm run build`            | Type-checks (`tsc -b`) and builds to `dist/`                                                    |
| `npm run preview`          | Serves `dist/` on http://localhost:4173 with the same CSP as a real host                        |
| `npm run typecheck`        | `tsc -b`, no output                                                                             |
| `npm run lint`             | ESLint over the repository                                                                      |
| `npm run format`           | Prettier, writes                                                                                |
| `npm run format:check`     | Prettier, checks only (CI)                                                                      |
| `npm test`                 | Vitest, once                                                                                    |
| `npm run test:watch`       | Vitest in watch mode                                                                            |
| `npm run e2e`              | Playwright against the production build (`npm run build` first)                                 |
| `npm run e2e:dev`          | The same specs against the dev server                                                           |
| `npm run e2e:perf`         | Frame-rate specs (`e2e/map.perf.spec.ts`), one worker; run on a quiet machine, not in CI        |
| `npm run generate:samples` | Writes the 83 course files to `sample-data/School`                                              |
| `npm run generate:scale`   | Writes the 583-file scale folder (`--with-index` adds its `.tou`)                               |
| `npm run verify:data`      | Independent check of both generated folders (every PDF/DOCX/PPTX/PNG/JPG parses, counts, index) |
| `npm run checksum`         | `-- <folder> --save f.json` / `--compare f.json`: proves a folder is byte-for-byte unchanged    |
| `npm run check`            | Everything CI runs, in order, plus the e2e specs                                                |

## Testing

- **Unit:** `npm test` (Vitest, jsdom, fake IndexedDB). Tests live beside the code they test.
- **End to end:** `npm run build && npm run e2e`, or `npm run e2e:dev` against the dev server. Playwright drives the
  Chrome you already have (`channel: 'chrome'`). Never run `npx playwright install`.
- **Frame rates:** `npm run e2e:perf` (pan, zoom and scroll above 50 fps). Close other apps first.
- **Real folders in tests:** the native folder picker cannot be automated, so the specs replace
  `showDirectoryPicker` with a folder in Chrome's origin-private file system and copy `sample-data/` into it byte for
  byte. The app then uses its real folder code: listing, `.tou` writes, reload, rename detection and all.
- `E2E_PORT=5170 npm run e2e:dev` points the specs at a dev server that is already running on another port.

## Requirement evidence

Open **/lab** (`#/lab`) in the running app: **Run all checks** measures every automatic requirement on your
computer and **Download report** saves the numbers as JSON. [`docs/evidence.md`](docs/evidence.md) has the manual
steps (screenshots, the Performance panel, the Network panel) and where to file them.

| Req | What proves it                                                                                                                      |
| --- | ----------------------------------------------------------------------------------------------------------------------------------- |
| R1  | `#/hello` from `npm run dev` and from the build; `e2e/hello.spec.ts` in both modes                                                  |
| R2  | `#/styles`: 5 swatches with contrast, the fonts, 13 icons, 6 components × 4 states; `hello.spec.ts`                                 |
| R3  | Open a folder of 200+ files, listed in under 2 s, Open in a new tab, no Reconnect after reload; `folder.spec.ts`, Lab `r3-listing`  |
| R4  | Link one file to three concepts: one copy on disk (checksum), survives reload, rename and Undo; `jimmy.spec.ts`, Lab `r4-integrity` |
| R5  | `m_fifty`: 50 concepts, 80 labelled arrows, wheel/pinch/buttons, click vs drag, positions kept; `map.spec.ts`, `map.perf.spec.ts`   |
| R6  | Focus fades exactly the graph-search set, under 100 ms; `src/lib/graph/focus.test.ts`, `map.spec.ts`, Lab `r6-focus`                |
| R7  | Drag from the panel, the Folders tree and Finder; link mode by mouse and keyboard; `linking.spec.ts`                                |
| R8  | 583 files, clusters, virtual lists, first index under 10 s, reopen under 1 s; `scale.spec.ts`, Lab `r8-*`                           |
| R9  | 10 phrase queries (9 in the top 3), tokens, filters, under 100 ms; `search.spec.ts`, Lab `r9-*`                                     |
| R10 | Unlinked inbox suggestions (8 of 10), on device; `search.spec.ts`, Lab `r10-suggest` (also on your own folder)                      |
| R11 | Only fonts leave the computer, Demo mode everywhere, the lock; `privacy.spec.ts`, Lab `r11-*`                                       |
| R12 | Folders built from the map, one file in three folders, counts agree; `folders.spec.ts`, Lab `r12-folders`                           |

## Project structure

```
src/
  main.tsx  App.tsx  routes.tsx     entry, providers, HashRouter routes
  styles/index.css                  Tailwind v4 entry, @theme tokens (brand palette, type scale)
  app/                              shell: sidebar, topbar, status bar, toasts, dialogs
  features/
    home/ map/ concept/ file/ linking/ folders/ library/ search/   the screens
    privacy/ settings/ workspace/                                  Demo mode, lock, settings, folder opening
    hello/ lab/                                                    R1/R2 screens and the Requirement lab
  components/ui/                    primitives (Button, Chip, Switch, FileRow, ConceptNodeShape, …)
  components/react-bits/            licensed React Bits Pro files (git-ignored, see below)
  lib/
    model/    types, ids, .tou schema, validation and migration
    graph/    hierarchy, focus set, clusters, layout (pure, unit-tested)
    store/    zustand slices, undo history, Demo-mode selectors
    fs/       FileSystemProvider: your folder (File System Access) or the bundled sample
    persist/  IndexedDB cache, .tou read/write, writer lock
    search/   text extraction in a worker, MiniSearch index, query parser, TF-IDF suggestions
    privacy/  passcode hashing (PBKDF2), CSP and network monitor
    perf/     timers, fps meter, FPS badge (?perf=1)
    sample/   starter maps and the sample corpus
scripts/      data generators, verify-dataset, checksum
e2e/          Playwright specs and their support code
docs/         evidence.md: the manual evidence steps
```

## Privacy

- No request carries a file name or a file's contents. The only hosts contacted are `fonts.googleapis.com` and
  `fonts.gstatic.com`; a Content-Security-Policy in the built app refuses everything else.
- **Demo mode** hides every file marked private on every screen, blurs personal-note previews and shows "Demo
  Student" instead of your name, all in one render.
- The **passcode** is stored only as a salted PBKDF2-SHA-256 hash (Web Crypto, 600 000 iterations). ⌘⇧L locks.
- Your data lives in the folder you chose (`tree-of-understanding.tou`, plain JSON) and in this browser's IndexedDB.

## React Bits Pro licence

Three animated components come from React Bits Pro, which is licensed to one person on the team.

- The licensed files (`src/components/react-bits/*.tsx`) are **git-ignored and never committed**. Without them, the
  wrappers in `src/components/ui/{reveal-text,proof-line,dotted-backdrop}.tsx` fall back to Motion/CSS with the same
  props, so you can run, build and test everything without a key.
- The key belongs to the licence holder and lives only in their git-ignored `.env.local` as
  `REACTBITS_LICENSE_KEY` (see `.env.example`); `components.json` reads `${REACTBITS_LICENSE_KEY}`. Only the licence
  holder installs the files, with the commands in `src/components/react-bits/README.md`. Ask them; never share or
  paste the key anywhere.
- CI fails if a key-shaped string is committed.

## Contributing

- Branch from `main`, keep pull requests small, and run `npm run check` before you open one. CI must be green.
- Prettier and ESLint decide formatting and style; use the design tokens (`bg-surface`, `text-ink-muted`, `mist-*`,
  `blue-*`), never raw hex values in components.
- React 18: shadcn's generated components assume React 19's ref-as-prop. Any primitive used with `asChild` or that
  needs a ref must be wrapped in `React.forwardRef`.

## Troubleshooting

- **Port 5173 or 4173 is busy:** `lsof -ti:5173 | xargs kill` (or 4173), or run `npx vite --port 5174`.
- **A "Reconnect" banner after closing every tab:** Chrome asks again for folder access in a new session; click
  Reconnect once. Within a session, a reload keeps access.
- **"Read-only in this tab":** the workspace is open in another tab, which holds the right to write. Close it or
  work there.
- **Safari or Firefox:** no File System Access API, so the sample workspace opens read-only and "Open a folder" is
  unavailable. Use desktop Chrome or Edge.
