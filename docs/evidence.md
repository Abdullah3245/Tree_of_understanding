# Requirement evidence

Most of R1–R12 is measured for you: the e2e specs (`npm run build && npm run e2e`) and the **Requirement lab**
(`#/lab`, **Run all checks**, then **Download report**). This page covers what a script cannot do: screenshots of a
real window, a folder on your own disk, the DevTools Performance and Network panels, a drag from Finder, and R10 on
real lecture PDFs.

Use desktop Chrome or Edge at 100 % zoom in a 1280 × 800 window or larger, on the production build
(`npm run build && npm run preview`, http://localhost:4173) unless a step says otherwise. Save every screenshot and
file under `docs/evidence/` with the step id in its name (`M3-listing.png`, `M5-trace.json`, `lab-report-….json`) and
tick the step in the table at the end.

## M-lab — the Lab report (all requirements)

1. On the build, open `#/lab`. The workspace card says "Sample workspace" and "83 files".
2. Click **Run all checks**. Every card ends as Pass, Skipped or Manual; none says Fail. Skipped cards on the sample
   workspace are those that need 500 files.
3. Click **Load scale data set**. The workspace card reads "583 files". Click **Run all checks** again: `r3-listing`,
   `r5-map`, `r6-focus`, `r8-index`, `r9-search`, `r9-tokens`, `r10-suggest` and `r12-folders` pass.
4. Reload the page (⌘R), return to `#/lab` and run `r8-reopen`: Pass, under 1000 ms. (On `npm run dev` this number is
   higher because nothing is bundled; measure it on the build.)
5. Click **Download report** and save `lab-report-<date>.json` in `docs/evidence/`. Screenshot the page with the tally
   line visible (`M-lab.png`).

## M1 — R1, Hello world

1. `npm run build && npm run preview`, open http://localhost:4173/#/hello in a 1280 × 800 window.
2. Screenshot it (`M1-build.png`): the heading in Fjalla One, the brand colours, no console errors.
3. `npm run dev`, open http://localhost:5173/#/hello, screenshot again (`M1-dev.png`).

## M2 — R2, Styles

1. On the build, open `#/styles` at 100 % zoom.
2. Check: five swatches with their names, hex values and contrast ratios; Fjalla One and Cantarell (regular and bold)
   samples; thirteen icons; six components in four states (default, hover, selected, disabled), and every state of
   the concept node (including "Link target") in the strip below the table.
3. Screenshot the whole page (DevTools › ⌘⇧P › "Capture full size screenshot") as `M2-styles.png`.

## M3 — R3, your own folder

1. Pick a real course folder with **200 files or more** (or `sample-data/Scale` from
   `npm run generate:scale -- sample-data/Scale --with-index`). If Chrome refuses a folder directly inside Documents
   or Downloads, pick one a level deeper.
2. Click **Open a folder**, then **Choose folder**, and allow access. The status bar reads "<folder> · n files";
   hover that text to see "Listed n files in x ms" (under 2000 ms), or read `scan` in the Lab's Timers table.
   Screenshot both (`M3-listing.png`).
3. In **All files**, open one file of each kind (PDF, DOCX, PPTX, image, Markdown or text): each opens in a new tab
   titled with the file's name and shows its contents. Nothing is downloaded.
4. Reconnect, in three steps (D28):
   1. Reload the tab (⌘R). The workspace opens with **no Reconnect banner**; the permission lasts the session.
   2. Close **every** Chrome window, start Chrome again and open the app. A banner offers **Reconnect**: unless
      "Allow on every visit" was chosen, Chrome forgets folder access when the last window closes (expected).
   3. Click **Reconnect** and choose **Allow on every visit**. The listing returns with the same maps and links;
      nothing was lost. Screenshot the banner and the restored workspace (`M3-reconnect-1.png`,
      `M3-reconnect-2.png`).
   4. Close every Chrome window again and reopen the app: with "Allow on every visit" there is no banner this time.

## M4 — R4, the folder is unchanged

1. Before linking: `npm run checksum -- "<your folder>" --save docs/evidence/M4-before.json`.
2. In the app, link one file to three concepts (the Jimmy flow: BFS → Shortest Paths → Dijkstra). The panel says
   "one file, 3 concepts".
3. After linking: `npm run checksum -- "<your folder>" --compare docs/evidence/M4-before.json`. It exits 0 and
   reports the same count and digest. The only file that may differ is `tree-of-understanding.tou`, which the
   checksum leaves out. Save the terminal output as `M4-compare.txt`.
4. In Finder, check the file still exists exactly once.

## M5 — R5, frames in the Performance panel (D19)

1. On the build, open `#/map/m_fifty?perf=1` (the Fifty concepts map, 50 concepts and 80 relationships). The FPS badge
   appears in the corner.
2. Click **Concept 1**, then press **1** so the map is at 100 % centred on it (the zoom readout says 100 %). At
   least 20 relationship labels are on screen and readable.
3. DevTools › **Performance**, CPU throttling off, click Record. For 5 seconds: wheel-zoom in and out, drag the map
   around, pinch on the trackpad. Stop.
4. In the Frames track, no frame is longer than 20 ms in the interaction; the summary is 50 fps or more. Save the
   trace (`M5-trace.json`) and a screenshot of the Frames track (`M5-frames.png`).
5. Repeat once on `#/map/m_scale?perf=1` after **Lab › Load scale data set**, with **Cluster concepts** on.

## M7 — R7, drag from Finder

1. Open the sample workspace's Algorithms map.
2. Drag a PDF from Finder (or Explorer) onto the **Dijkstra** concept: the concept highlights while you hover.
3. Drop it. The "Link to Dijkstra" dialog opens; choose a label and confirm. The toast confirms the link.
4. Drag a file that is already in the workspace: it is linked in place, not copied. A file from outside the
   workspace is copied once into `Inbox/` and linked.
5. Record a short screen capture (`M7-finder.mov`) or two screenshots.

## M10 — R10, suggestions on real lecture files (D21)

Done once by the team; the app downloads nothing.

1. In a new folder (for example `~/Course-R10/`), download **10 openly licensed lecture PDFs** (CC BY or similar:
   MIT OpenCourseWare, OpenStax, university open courseware) on topics that match concepts in your maps. Keep the
   licence and source URL of each in `docs/evidence/M10-sources.md`.
2. Create `r10-expected.json` in the folder's root: the right concept for each file, by exact concept name.

   ```json
   {
     "lecture-07-dijkstra.pdf": "Dijkstra",
     "slides/bfs-intro.pdf": "BFS"
   }
   ```

3. Open the folder with **Open a folder**. Build or import a map that contains those concepts, and leave the ten
   files unlinked.
4. Open `#/lab` and click **Run on this folder** on the R10 card. It passes when the top suggestion is right for at
   least **8 of 10** files, each under **1000 ms**, with **0** requests to any host other than the font hosts.
5. Download the report (`M10-lab-report.json`) and screenshot the card (`M10.png`).

## M11 — R11, the Network panel

1. On the build, open DevTools › **Network**, tick **Preserve log** and **Disable cache**, then reload.
2. Run the Jimmy flow: open Algorithms, focus BFS, open its PDF, link it to Dijkstra, search `priority queue`.
3. The only hosts in the list are this computer, `fonts.googleapis.com` and `fonts.gstatic.com`. Type a file name
   (for example `BFS_shortest`) into the Network filter: **no rows**. Save the HAR (`M11.har`, without content) and
   a screenshot (`M11-network.png`).
4. **Settings › Network** (`#/settings/network`) shows the same: only the two font hosts.
5. Turn on **Demo mode**: private files disappear from the sidebar counts, Library, maps and search, the
   personal-note preview is blurred, and the greeting reads "Demo Student". Screenshot (`M11-demo.png`).
6. Set a passcode, press ⌘⇧L: the lock screen covers everything and survives a reload. Screenshot (`M11-lock.png`).

## Checklist

| Step  | Requirement | File(s) in `docs/evidence/`                                  | Done |
| ----- | ----------- | ------------------------------------------------------------ | ---- |
| M-lab | R1–R12      | `lab-report-….json`, `M-lab.png`                             |      |
| M1    | R1          | `M1-build.png`, `M1-dev.png`                                 |      |
| M2    | R2          | `M2-styles.png`                                              |      |
| M3    | R3          | `M3-listing.png`, `M3-reconnect-1/2.png`                     |      |
| M4    | R4          | `M4-before.json`, `M4-compare.txt`                           |      |
| M5    | R5          | `M5-trace.json`, `M5-frames.png`                             |      |
| M7    | R7          | `M7-finder.mov`                                              |      |
| M10   | R10         | `M10-sources.md`, `M10-lab-report.json`, `M10.png`           |      |
| M11   | R11         | `M11.har`, `M11-network.png`, `M11-demo.png`, `M11-lock.png` |      |
