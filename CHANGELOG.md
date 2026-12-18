# Changelog

All notable changes to Transcodify are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project follows [Semantic Versioning](https://semver.org/).

## Versioning policy

- **Major** (`X.0.0`) — branding, data-format, IPC, or behaviour changes that require user action.
- **Minor** (`X.Y.0`) — new features or notable improvements.
- **Patch** (`X.Y.Z`) — bug fixes, small interface tweaks, and documentation only.

## [Unreleased]

## [1.1.0] - 2026-12-18

### Changed

- Upgraded the desktop runtime to Electron 45.8.2 with electron-vite 6, Vite 8,
  @vitejs/plugin-react 6, React 19.3.1, i18next 27, react-i18next 18, jsdom 31,
  @testing-library/jest-dom 8, and @types/node 26.
- Moved the bundled engine to FFmpeg 9.1 and re-validated the full conversion matrix against it.
- Moved development and CI to Node.js 26 LTS, and refreshed the GitHub Actions majors used by all
  workflows.
- Renamed the Vitest configuration to `.mts` for the native Vite config loader.
- Added Vite client types for the renderer so TypeScript 6 resolves the global stylesheet import.

## [1.0.2] - 2026-12-18

### Changed

- Updated the project contact email to `bghub@balnaimi.com` in the package metadata, citation,
  license, contributor guide, and code of conduct.

## [1.0.1] - 2026-12-18

### Fixed

- The language switch in the top bar now has its accessible label in both locales instead of
  exposing a raw translation key on hover.

## [1.0.0] - 2026-12-18

### Added

- Ground-up design for Transcodify: a new forest-and-lime identity, a top navigation rail, a
  queue driven workspace, a denser output inspector, rebuilt settings cards, a comparison player,
  and polished light, dark, and system themes.
- English is now the default interface language. Arabic can be selected from the top bar or from
  Settings and is shipped as a standalone JSON resource with right-to-left layout and clear Modern
  Standard Arabic copy.
- New bilingual product site on GitHub Pages with an English default, an Arabic language switch,
  live latest-release download links, and real application screenshots.
- GitHub-native delivery: CI, CodeQL, dependency review, Dependabot, Pages deployment, release
  publishing, issue forms, pull request template, discussions, security policy, and code owners.
- The built-in player, quality measurement, target-size mode, hardware probing, presets, persistent
  queue, output location modes, color-coded engine diagnostics, and command details are all preserved
  through the redesign.
- The CI workflow now runs the full FFmpeg conversion matrix against the pinned engine.
- A development container for Codespaces and VS Code Dev Containers, plus repository-level
  Copilot instructions that point to the project rules.
- `npm run format:check`, `npm run test:visual`, and `npm run gen:icon` support the new workflow.

### Changed

- The application, package, protocol, environment variables, window metadata, installers, and
  user-data folder are now named Transcodify. Unsigned Forgejo update checks were replaced with the
  GitHub Releases API.
- The Linux AppImage is published as `Transcodify-<version>.AppImage` with a matching `.sha256`
  asset. The bundled FFmpeg engine remains pinned and checksum-verified. electron-builder is told
  not to publish implicitly, leaving the GitHub Release step in charge of assets.
- Build instructions, architecture notes, and format reference are written in English. Historical
  Tahweel design rules and repository templates are no longer used.

### Security

- The renderer keeps context isolation, sandboxing, and a strict preload bridge. Only HTTP(S)
  links are opened externally, and update downloads are verified against the published checksum
  before they are reported as ready.

## [0.8.0] - 2026-10-01

### Added

- Persistent conversion queue that survives restarts.
- In-app update download with SHA-256 verification.
- Visual regression checks for the core screens.
