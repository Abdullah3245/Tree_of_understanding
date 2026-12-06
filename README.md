# Tree of Understanding

Tree of Understanding is a browser app for organizing and finding study materials through the ideas they cover. Each subject has a concept map, with labeled arrows showing relationships such as prerequisites and examples. Selecting a concept brings its related ideas and study files into focus.

A lecture, note, or assignment can be linked to several concepts while keeping a single copy in its original folder. The **Folders** view shows those same links as a browsable hierarchy. Search looks inside supported files, and the app can suggest a concept for a file that has yet to be linked. File processing and search run locally.

The clickable low-fidelity prototype follows one flow across four screens, from opening a subject to linking a file to another concept. Open the [lo-fi prototype](docs/lofi-prototype.html) in a browser and follow the arrows.

## Run locally

Use Node.js 22 (22.13 or newer). If you use `nvm`, run `nvm use` to select the project's Node.js version.

Run these commands from the project directory.

```bash
npm ci
npm run dev
```

Open <http://localhost:5173>.

To build and preview the production version locally, run the following commands and open <http://localhost:4173>.

```bash
npm run build
npm run preview
```

## Open a local folder

1. Open the app in desktop Chrome or Edge and select **Open a folder**.
2. Choose the folder that contains your course materials and grant access in the browser prompt. The browser gives the app access to the folder you select through the File System Access API.
3. Once the folder opens, browse its files, link them to concepts, and search the contents of supported files.

The app scans the folder and its subfolders. Your existing files stay in place, and a file linked to multiple concepts still has one copy on disk. The app reads or creates `tree-of-understanding.tou` in the selected folder to save concept maps, relationships, and file links. The browser also keeps a local cache. If the browser asks for folder access again on a later visit, select **Reconnect** to restore it.

## Try the demo

On first launch, the app opens a built-in sample workspace with maps for Algorithms, Biology, and HCI. You can try the sample as soon as the app opens.

1. Open **Algorithms** and select **BFS** to see the concept and its linked files.
2. Preview **BFS_shortest_paths.pdf**, choose **Link to another concept**, and connect it to **Dijkstra**.
3. Open **Folders** to see the file under both concepts, or search for `priority queue` to find materials by their contents.

To try opening a real folder with sample files, run `npm run generate:samples` and select `sample-data/School` through **Open a folder**.

### Demo mode for presenting

Turn on **Demo mode** in the sidebar or Settings before showing a workspace. It hides files marked private, blurs previews of personal notes, and displays **Demo Student** in place of your name. If you set a passcode, the app asks for it when you turn Demo mode off.

## Repository structure

```text
src/
  main.tsx, App.tsx, routes.tsx  App entry point, providers, and routes
  app/                         Shared app shell, navigation, and dialogs
  features/                    Screens for maps, files, search, settings, and other workflows
  components/                  Reusable UI components
  hooks/                       Shared React hooks
  styles/                      Global styles and design tokens
  lib/                         Core logic
    fs/                        Local-folder and sample file providers
    graph/                     Map relationships, layout, and focus
    model/                     Workspace data types and the .tou format
    persist/                   Workspace saves, folder permissions, and IndexedDB cache
    privacy/                   Demo mode and passcode behavior
    sample/                    Sample maps and study materials
    search/                    File text extraction, indexing, and suggestions
    store/                     App state, view selectors, and undo history
public/                        Static assets
scripts/                       Sample data generation and verification
e2e/                           Playwright tests and fixtures
docs/                          Demo prototype and manual verification guide
.github/                       GitHub Actions workflows
```

## AI usage

I used Claude Code to turn our team’s research, Figma prototype, and TA-approved requirements into a working app. I directed the work in stages. Claude Fable 5.2 planned the implementation, and Claude Opus 5.5 agents built it.

During implementation, I set the design constraints, requested feature changes, and approved a test fix. I also decided when and where the code could be pushed.
