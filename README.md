# Recap

Stacked photo and video recaps: each picture shrinks, in steps, onto the next one.
Built with TanStack Start, Astryx components and Mediabunny. Files stay in the browser.

    bun install
    bun run dev      # http://localhost:3000

- `src/engine/timeline.ts`: timing, default landing spots and card paths
- `src/engine/render.ts`: draws one frame, shared by preview and export
- `src/engine/export.ts`: MP4 encoding and sound mixing
- `src/editor/`: the interface, undo history and saved project

Keys: Space plays, arrows step a frame (Shift for 10), Delete removes a clip,
Cmd+Z and Shift+Cmd+Z undo and redo, Alt+arrows move the focused clip.

## Deploy

`bun run build` writes a static site to `dist/client`, which any static host can serve.

Set `VITE_SITE_URL` (for example `https://your-domain.com`) when building. It fills in the
canonical link, share image address and sitemap. On Vercel and Netlify it's picked up
automatically. Page copy and search text live in `src/site.ts`.

After changing `src/theme/recap.ts`, run `bunx astryx theme build src/theme/recap.ts`.
