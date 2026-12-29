# Architecture

Transcodify is an offline, Electron-based, desktop-only application. It keeps long-running media work in
the main process and exposes a narrow, typed bridge to a React renderer.

## Process model

```text
Renderer (React, sandboxed)
  |  window.api (contextBridge)
  v
Preload (no Node access exposed beyond the typed API)
  |
  v
Main process
  |-- FFmpeg / FFprobe child processes
  |-- media protocol (transcodify-media://) for the player
  |-- local settings and queue files under the Electron user-data folder
  `-- optional GitHub Releases update check
```

- **Main process** (`src/main/`): window lifecycle, single-instance lock, settings, engine
  detection, probe queue, conversion planning, job execution, updater, and local persistence.
- **Preload** (`src/preload/`): a small allow-list of IPC methods exposed as `window.api` with
  `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`.
- **Renderer** (`src/renderer/`): interface, localization, drag and drop, queue presentation, the
  built-in comparison player, and the localized in-app guide. It never spawns processes or touches
  the filesystem directly.
- **Shared** (`src/shared/`): types, pure media and color helpers, presets, and small utilities used
  by both sides.

## Conversion pipeline

1. **Add files.** The renderer asks the main process to probe files with `ffprobe`. Files are
   classified as video with audio, video without audio, audio, or unknown, and settings are adapted
   so audio-only files never receive a video target.
2. **Plan.** `src/main/ffmpeg/plan.ts` turns a target, quality, resolution, framing, hardware mode,
   optional target size, specific track selection, and trim/rotation/loudness edits into an explicit
   FFmpeg argument vector. Shared helpers decide which audio and subtitle tracks the target can
   carry. HDR10/HLG and 10-bit sources are kept for HEVC, AV1, and VP9 targets or tone-mapped to
   SDR for targets that cannot carry them; 10-bit output uses the CPU encoder. A preflight estimate
   can encode a five-second sample with the same plan and scale its measured size and wall-clock
   time to the effective duration. FFmpeg command lines are displayed and copyable so every output
   is reproducible.
3. **Queue.** Jobs remain explicit until the user starts them. Progress is parsed from FFmpeg's
   `-progress` stream. Jobs can be paused and resumed individually, cancelled, retried, removed,
   and restored after a restart (paused jobs return as interrupted). The app keeps the machine
   awake while work can run and, when enabled, posts a localized completion notification if the
   window is in the background.
4. **Verify.** After encoding, the output is inspected with `ffprobe`. Partial files are cleaned up
   on failure or cancellation.
5. **Compare.** The player streams either side through `transcodify-media://`, with byte-range
   support, and can generate a short FFmpeg preview for containers or codecs Chromium cannot decode.
   Quality reports use VMAF, with SSIM and PSNR fallbacks.

## Engine detection

The app resolves FFmpeg in this order:

1. A custom binary selected in Settings.
2. The bundled engine staged into `build/ffmpeg` during packaging and shipped under
   `resources/ffmpeg`.
3. `ffmpeg` found on the system `PATH`.

Capabilities (encoders, muxers, hardware candidates) are read from the binary itself. Hardware
acceleration candidates are validated with real test encodes and cached for seven days. Any
failure falls back to software encoding.

## Local data and privacy

Settings, the persisted queue, the engine cache, and preview clips live under Electron's
`userData` folder. No conversion data leaves the machine. The only application network request is
the release check, which runs at startup and from Settings. The updater downloads the new AppImage
and verifies it against the published SHA-256 before reporting success.

## Interface and localization

- The renderer starts in English. The complete English interface lives in
  `src/renderer/src/locales/en.json`.
- Arabic lives only in `src/renderer/src/locales/ar.json`. It is loaded on demand through a dynamic
  import, and its copy uses simple Modern Standard Arabic. Layout uses logical CSS properties, so
  setting `dir="rtl"` mirrors the interface without a second stylesheet.
- Theme preference is stored in `localStorage`; the interface follows the system setting by
  default. The visual system is defined by CSS custom properties in
  `src/renderer/src/styles/global.css`.
- `settings.interfaceMode` stores the Simple or Advanced view. Simple is the default: the Convert
  page shows Format, Preset, Quality, and essential queue controls, and Settings keeps output
  location, appearance, and About. Advanced reveals every conversion and settings control.
  Switching views never changes queued files, jobs, or saved settings.

## Release and update flow

- `.github/workflows/ci.yml` validates formatting, linting, types, tests, and the production build.
- Pushing a `v*` tag triggers `.github/workflows/release.yml`: it fetches the pinned engine,
  packages an AppImage, writes a SHA-256 file, and publishes the assets through GitHub Releases.
- In the app, release metadata comes from the GitHub Releases API. The latest non-prerelease
  release is selected, preferring the `.AppImage` asset over checksum and metadata files. The app
  checks on startup and Settings offers a manual check; the update dock downloads and verifies the
  AppImage into the user's Downloads folder.
- `.github/workflows/pages.yml` publishes the static site in `site/` to GitHub Pages.

## Site

The GitHub Pages site is static and has no build step. English copy is present in `index.html` for
search engines and first paint; `site/main.js` applies the selected language from
`site/locales/*.json` and updates the main download links from the latest GitHub Release. All text
insertion uses `textContent`.
