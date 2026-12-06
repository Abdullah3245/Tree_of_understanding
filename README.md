# Tree of Understanding

Tree of Understanding is a browser app that helps students organize and find study materials using concept maps. Students can link a single file to multiple concepts without duplicating it, browse the same materials in a folder view, and search the contents of their files. Study files are processed locally.

## Run locally

Use Node.js 22 (22.13 or newer). If you use `nvm`, run `nvm use` to select the project's Node.js version.

Run these commands from the project directory.

```bash
npm ci
npm run dev
```

Open <http://localhost:5173>. The app starts with a sample workspace. To use your own study materials, open the app in desktop Chrome or Edge and choose **Open a folder**.

## AI usage

I used Claude Code to turn our team’s research, Figma prototype, and TA-approved requirements into a working app. I directed the work in stages. Claude Fable 5.2 planned the implementation, and Claude Opus 5.5 agents built it. I set the design constraints, requested feature changes, approved a test fix, and decided when and where the code could be pushed.
