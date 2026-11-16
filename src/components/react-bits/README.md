# React Bits Pro (licensed, local only)

These three files are licensed React Bits Pro source. They are git-ignored and never committed (plan D29):

- `staggered-text.tsx`: `npx shadcn@4.23.0 add @reactbits-starter/staggered-text-tw --yes </dev/null`
- `blur-highlight.tsx`: `npx shadcn@4.23.0 add @reactbits-starter/blur-highlight-tw --yes </dev/null`
- `flicker.tsx`: `npx shadcn@4.23.0 add @reactbits-starter/flicker-tw --yes </dev/null`

Only the licence holder installs them, with `REACTBITS_LICENSE_KEY` in their own `.env.local`. Never share the key.
Do not copy these files to other repos or public gists, and do not edit them: restyle through the wrappers in
`src/components/ui/{reveal-text,proof-line,dotted-backdrop}.tsx`, the only files that load them. Without the files
the wrappers fall back to Motion/CSS with the same props, so everyone else can build and test normally.
