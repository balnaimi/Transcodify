# Changelog

All notable changes to Transcodify are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project follows [Semantic Versioning](https://semver.org/).

## Versioning policy

- **Major** (`X.0.0`) — branding, data-format, IPC, or behaviour changes that require user action.
- **Minor** (`X.Y.0`) — new features or notable improvements.
- **Patch** (`X.Y.Z`) — bug fixes, small interface tweaks, and documentation only.

## [Unreleased]

### Changed

- Clarified in the README and website that Transcodify is a personal project shaped around the
  author's own needs and shared publicly for others to use or learn from.

## [1.7.0] - 2026-12-29

### Added

- Simple and Advanced interface views with a switch in the top bar. Simple keeps the Convert page to
  Format, Preset, Quality, and essential queue actions, and keeps Settings to output location,
  language, appearance, and updates. Advanced exposes resolution, hardware selection, remux, target
  size, track selection, trimming, rotation, color handling, job details, and the engine, naming,
  performance, and behavior cards. The choice is saved with the settings.
- A Guide section that explains both views and how to switch between them.

### Changed

- Simple is the default view. Settings saved by older versions without a view choice also open in
  Simple, and switching views keeps queued files, jobs, and saved settings intact.

## [1.6.1] - 2026-12-26

### Changed

- Removed the app's narrow-screen and mobile responsive layouts. The interface always uses the
  desktop layout, the renderer no longer declares a mobile viewport, and the window minimum size is
  now 1120 x 700.
- Clarified in the README and website that Transcodify is a desktop-only Linux application.

## [1.6.0] - 2026-12-25

### Added

- A manual Check for updates control in Settings → About, with checking, up-to-date, update
  available, and failure states. When a newer release is found, the existing update panel lets
  the user download it in the app with progress, cancellation, and checksum verification.
- Structured release-check errors so a failed update check is shown as a failure instead of being
  reported as up to date.

### Changed

- The in-app guide now explains automatic startup checks and the manual check in Settings.
- The website explains that updates can be checked and downloaded from the app.

## [1.5.0] - 2026-12-25

### Added

- An in-app user guide in the Guide tab, available offline in English and Arabic. It covers the
  quick start, formats and video options, tracks, subtitles and edits, queue controls, comparison
  and quality checks, settings, troubleshooting, privacy, updates, and licensing, with quick links
  to the converter and settings.
- Visual regression coverage for the guide page.

### Changed

- `LICENSE` is now the canonical GPLv3 text. The project-specific GPL-3.0-or-later notice lives in
  `NOTICE`, which is packaged alongside `LICENSE` and `THIRD-PARTY.md`.
- Switching pages returns the content scroll position to the top.

## [1.4.1] - 2026-12-23

### Changed

- Relicensed Transcodify under GPL-3.0-or-later, matching the GPLv3-based FFmpeg engine. Updated
  the license text, package and citation metadata, in-app About text, README, contributor guide,
  third-party notices, and website copy and links. The AppImage now includes `LICENSE` and
  `THIRD-PARTY.md` under its `resources` folder. No conversion behavior changed.

## [1.4.0] - 2026-12-19

### Added

- HDR and 10-bit color for HEVC, AV1, and VP9 targets. HDR10 and HLG sources keep their 10-bit
  depth and color metadata; HDR10 static metadata is preserved when present. Automatic mode
  preserves compatible color; the new HDR / 10-bit control can convert HDR to SDR and limit output
  to 8-bit.
- HDR-to-SDR tone mapping for 8-bit targets, including HDR sources converted to H.264, MPEG-4,
  image, and other SDR-only outputs.
- Source HDR10, HLG, and 10-bit badges in the queue, plus target-aware hints when a format cannot
  carry HDR/10-bit color.
- The probe now records color primaries, transfer, matrix, range, and bit depth for video streams.

### Changed

- 10-bit output uses the software encoder so HDR filters and high-bit-depth encoding stay
  predictable; the HDR hints and plan notes mention the CPU fallback.
- HDR sources targeting formats without 10-bit support are tone-mapped instead of being converted to
  8-bit without tone mapping.
- Queue options without `hdrMode` default to `auto`; 10-bit SDR sources keep their depth when the
  target supports it.
- Tone-mapped SDR output drops stale HDR10 and dynamic HDR frame metadata, so players do not
  treat the converted stream as HDR.

## [1.3.0] - 2026-12-19

### Added

- Per-file audio and subtitle track selection: pick a stream by language, title, or codec, or keep
  the first/all compatible tracks. Audio extraction can now choose a specific source track, and
  MP4/MOV/WebM text-subtitle conversion and Matroska subtitle copying honor the selected stream.
- Preflight estimates for queued jobs: encode a five-second sample with the real plan, then scale
  its measured size and wall-clock time to the effective output duration. Two-pass target-size
  jobs report the exact budget and time for both passes.
- Per-job pause and resume from the queue, a wake lock while a conversion is running or the queue
  is scheduling, and a localized desktop notification when the queue drains while the window is in
  the background. The notification can be disabled in Settings.

### Changed

- Queue files now store `subtitleTracks` (`none`, `all`, or a stream index) instead of the
  `keepSubtitles` boolean; queues saved by version 1.2 migrate automatically.
- Paused jobs are treated as active queue work for filtering and cancellation, and come back as
  interrupted if the app restarts while they are paused.

### Fixed

- Editing a multi-file selection no longer copies untouched audio/subtitle, trim, rotation, or
  loudness preferences from the first file onto every other selected file.

## [1.2.0] - 2026-12-19

### Added

- Track controls for video outputs: keep the first audio track or every audio track supported by
  MP4, MOV, MKV, WebM, and MPEG-TS targets, and carry text subtitle tracks into MP4, MOV, MKV, and
  WebM (image-based subtitles are kept when the container can copy them).
- Light editing in the output inspector: trim start and end in seconds, rotate video in 90-degree
  steps, and normalize audio loudness to about -16 LUFS with a -1.5 dBTP true peak.
- Trim, subtitle, rotation, and loudness preferences are preserved across remux toggles and queue
  restarts, with disabled controls and hints wherever the target cannot honour them.

### Changed

- Progress, ETA, and target-size bitrate calculations now use the trimmed duration, and two-pass
  size targeting accounts for every selected audio track.
- Trimming drops chapter markers because their timestamps no longer apply, and skips subtitle
  mapping so cue times cannot extend the trimmed output. Global metadata and chapters remain copied
  by the container defaults whenever they are supported.
- Remux continues to copy the first audio track and skip subtitles, rotation, and loudness
  normalization; the interface now states that explicitly.
- The output inspector scrolls with the page instead of sticking, so the expanded track and editing
  controls remain reachable on shorter windows.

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
