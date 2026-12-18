# AGENTS.md

Project instructions for automated contributors. Transcodify is an independent desktop product;
it does not follow an external repository's design standard.

## Read first

1. [`README.md`](README.md) — product overview, scripts, and local setup.
2. [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — process boundaries and data flow.
3. [`CHANGELOG.md`](CHANGELOG.md) — the current release and versioning policy.

## Product rules

- **Stack:** Electron 45, electron-vite 6, Vite 8, React 19, TypeScript 6, and plain CSS. The visual language
  lives in `src/renderer/src/styles/global.css`; there is no Tailwind or component library.
- **Language:** English is the default and the only language used for code, comments, identifiers,
  commit messages, and documentation. Interface copy belongs only in the locale JSON resources:
  `src/renderer/src/locales/en.json` and `ar.json` (plus `site/locales/` for the website). Arabic
  copy lives only in the Arabic resource files and uses simple Modern Standard Arabic. The language
  switch may show the native name `العربية` from a locale resource.
- **Offline and private:** every conversion runs locally. Network access is reserved for the
  optional update check against GitHub Releases and for the website's release lookup. Do not add
  telemetry, remote fonts, or cloud processing.
- **Icons:** use the fixed-size stroke icons in `src/renderer/src/icons.tsx`; no emoji and no
  ad-hoc SVG in components. The brand mark and icon source live in `src/renderer/src/components/Brand.tsx`
  and `build/icon.svg`.
- **Secrets and public artifacts:** never commit tokens, keys, `.env` files, private data, or
  downloadable FFmpeg binaries. The author identity is `balnaimi <bghub@balnaimi.com>`.
- **Versioning:** the version lives in `package.json`; update `CHANGELOG.md` for every user-facing
  change. Releases are built by GitHub Actions from `v*` tags.

## Commands

```bash
npm ci
npm run dev
npm run build
npm run lint
npm run typecheck
npm test
npm run test:coverage
npm run test:engine     # needs npm run fetch:ffmpeg first
npm run test:visual     # needs a display and ffmpeg
npm run package:linux   # builds Transcodify-<version>.AppImage
```

## Where things live

| Area                                         | Location                                     |
| -------------------------------------------- | -------------------------------------------- |
| Main process, FFmpeg planning and jobs       | `src/main/`                                  |
| Renderer UI and bilingual resources          | `src/renderer/src/`                          |
| Public preload bridge                        | `src/preload/`                               |
| Shared types and pure helpers                | `src/shared/`                                |
| Tests and visual references                  | `tests/`                                     |
| Static GitHub Pages site                     | `site/`                                      |
| GitHub Actions, security and community files | `.github/`, `SECURITY.md`, `CONTRIBUTING.md` |

Before opening a pull request, run `npm run format:check`, `npm run lint`, `npm run typecheck`, and
`npm test`.
