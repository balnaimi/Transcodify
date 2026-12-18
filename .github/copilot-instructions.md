# Copilot instructions

Read [`AGENTS.md`](../AGENTS.md) first. In short:

- Transcodify is an Electron 45 + React 19 + TypeScript desktop app with plain CSS in
  `src/renderer/src/styles/global.css`.
- English is the default. Interface copy belongs in `src/renderer/src/locales/en.json` and
  `ar.json`; Arabic lives only in the Arabic resource and should stay in simple Modern Standard
  Arabic.
- Keep all conversion work in the main process. The renderer talks to it only through the typed
  preload bridge in `src/preload/index.ts`.
- Use the icon set in `src/renderer/src/icons.tsx`; do not add emoji or inline SVG to components.
- Local-first privacy is a product requirement. Do not add telemetry, remote fonts, or cloud calls.
- Run `npm run format:check`, `npm run lint`, `npm run typecheck`, and `npm test` after changes.
