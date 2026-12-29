<p align="center">
  <img src="build/icon.svg" width="96" height="96" alt="Transcodify icon" />
</p>

<h1 align="center">Transcodify</h1>

<p align="center">
  <strong>Convert anything. Upload nothing.</strong><br />
  A calm, offline audio and video converter for Linux, powered by FFmpeg.
</p>

<p align="center">
  <a href="https://github.com/balnaimi/Transcodify/actions/workflows/ci.yml"><img src="https://github.com/balnaimi/Transcodify/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
  <a href="https://github.com/balnaimi/Transcodify/actions/workflows/codeql.yml"><img src="https://github.com/balnaimi/Transcodify/actions/workflows/codeql.yml/badge.svg" alt="CodeQL status" /></a>
  <a href="https://github.com/balnaimi/Transcodify/releases/latest"><img src="https://img.shields.io/github/v/release/balnaimi/Transcodify?label=release" alt="Latest release" /></a>
  <a href="https://balnaimi.github.io/Transcodify/"><img src="https://img.shields.io/badge/website-GitHub%20Pages-c8f25a" alt="Website" /></a>
</p>

<p align="center">
  <a href="https://balnaimi.github.io/Transcodify/">Website</a> ·
  <a href="#download">Download</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="docs/FORMATS.md">Formats</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="SECURITY.md">Security</a>
</p>

![Transcodify conversion queue](site/assets/screenshots/app-convert.png)

Transcodify is a redesigned successor to Tahweel. It is a desktop-only Linux application that bundles
FFmpeg, runs every conversion on your machine, and keeps the controls close without turning the
interface into a control panel.

> **A personal project.** I built Transcodify for my own use while learning to build software. It is
> shaped around my own needs rather than a general audience, and I share it publicly in case someone
> wants something similar or wants to learn from it.

## Features

- **Simple and advanced views.** Simple is the default: Format, Preset, and Quality stay in reach
  alongside the queue. Switch to Advanced in the top bar for resolution, hardware, remux, target
  size, track selection, trimming, rotation, color, engine, naming, and performance controls. The
  choice is saved.
- **36 checked output targets.** MP4, MKV, WebM, MOV, AVI, MPEG-TS, FLV, WMV, OGV, 3GP, GIF,
  WebP, APNG, MP3, AAC, Opus, Vorbis, FLAC, WAV, AIFF, AC-3, E-AC-3, MP2, WMA, AMR, and ALAC.
- **Remux without re-encoding.** Change the container in seconds when the source codecs fit.
- **Tracks and subtitles.** Choose a specific audio or subtitle track by language, title, or codec,
  or keep the first/all tracks. Text subtitles are converted for MP4, MOV, MKV, or WebM; image-based
  subtitles are copied when the container can hold them.
- **Light edits in the queue.** Trim by seconds, rotate video in 90-degree steps, and normalize
  loudness to about -16 LUFS. Metadata and chapters are preserved when the container supports them;
  chapter markers are dropped when trimming.
- **HDR and 10-bit color.** HDR10 and HLG sources keep their transfer, primaries, and 10-bit depth
  in HEVC, AV1, and VP9 outputs; HDR10 static metadata is preserved when present. Other targets and
  the "Convert to SDR" option tone-map HDR to SDR; 10-bit SDR sources keep their depth when the
  target supports it. 10-bit encoding uses the software encoder.
- **Estimate before you start.** Encode a five-second sample with the real plan to estimate output
  size and conversion time, including two-pass target-size jobs.
- **Hardware acceleration with a safe fallback.** VAAPI, NVENC, AMF, QSV, and VideoToolbox are
  validated with a real test encode and fall back to CPU if anything fails.
- **A queue you can trust.** Batch files, live progress, speed, ETA, per-job pause and resume,
  cancel and retry. The machine stays awake while work is running, a desktop notification reports
  when the queue finishes in the background, and the queue survives a restart.
- **Sensible presets and precise controls.** Quality, resolution, framing, hardware mode, or a full
  custom recipe.
- **Target-size mode.** Ask for 15 MB and Transcodify derives the bitrate from duration, then
  encodes in two passes to stay under the limit.
- **Compare before you commit.** A built-in player switches between original and result, plays them
  side by side, and measures quality with VMAF.
- **In-app update checks.** Transcodify checks GitHub Releases on startup and from Settings → About.
  When an update is available, the update panel downloads the AppImage into Downloads and verifies
  the published SHA-256 when present.
- **A visible command line.** Every job shows the exact FFmpeg command with a copy button.
- **A built-in user guide.** The Guide tab walks through the whole workflow in English and Arabic:
  file setup, formats and video options, tracks, subtitles and edits, queue controls, comparison,
  settings, troubleshooting, and privacy. It works offline and links straight to the converter and
  settings.
- **English by default, Arabic when you want it.** The English interface is the default. The
  complete Arabic interface is a standalone JSON resource in simple Modern Standard Arabic, with
  full right-to-left layout.
- **No account, no cloud, no telemetry.** The only network access is the optional update check
  against GitHub Releases.

## Download

Get the latest AppImage from [GitHub Releases](https://github.com/balnaimi/Transcodify/releases).
The release page publishes both `Transcodify-<version>.AppImage` and its `.sha256` file.

```bash
chmod +x Transcodify-*.AppImage
./Transcodify-*.AppImage
```

Verify a download before running it:

```bash
sha256sum -c Transcodify-*.AppImage.sha256
```

The AppImage targets a modern 64-bit Linux desktop and includes the pinned FFmpeg engine, so no
system FFmpeg installation is required. If the window cannot start because FUSE is unavailable,
run the AppImage with `--appimage-extract-and-run`.

## Development

Requirements: Node.js 26 or later, npm, and network access for the first dependency and engine
downloads.

```bash
npm ci
npm run fetch:ffmpeg
npm run dev
```

In development the app falls back to a system `ffmpeg` when the bundled engine has not been staged.
A development container is included for Codespaces and VS Code Dev Containers; it installs Node.js 26 and
runs `npm ci` on creation.

| Command                      | Purpose                                                             |
| ---------------------------- | ------------------------------------------------------------------- |
| `npm run dev`                | Start the Electron app with hot reload                              |
| `npm run build`              | Build main, preload, and renderer bundles                           |
| `npm run fetch:ffmpeg`       | Download and checksum-verify the pinned FFmpeg-Builds build         |
| `npm test`                   | Run the unit and component test suite                               |
| `npm run test:coverage`      | Run tests with V8 coverage                                          |
| `npm run test:engine`        | Run the full conversion matrix (requires the bundled engine)        |
| `npm run test:visual`        | Compare the core screens with the committed references              |
| `npm run test:visual:update` | Refresh visual references after a reviewed layout change            |
| `npm run package:linux`      | Build the Linux AppImage                                            |
| `npm run lint`               | ESLint                                                              |
| `npm run typecheck`          | TypeScript for main, preload, and renderer                          |
| `npm run format:check`       | Check formatting with Prettier                                      |
| `npm run gen:icon`           | Regenerate app icons and website brand assets from `build/icon.svg` |

The visual check needs a display and either the bundled or a system FFmpeg. Use `xvfb-run` in
headless CI if your environment has no display server.

### Localization

English copy lives in `src/renderer/src/locales/en.json`. Arabic copy lives only in
`src/renderer/src/locales/ar.json` and is dynamically imported when the user chooses Arabic. Both
files are checked for key parity and placeholder parity in `tests/locales.test.ts`. The website
follows the same rule with `site/locales/en.json` and `site/locales/ar.json`.

### Project layout

```text
src/main/       Electron main process, FFmpeg planning and conversion jobs
src/preload/    Narrow contextBridge API
src/renderer/   React interface, icons, styles, and locale resources
src/shared/     Shared types and pure helpers
tests/          Unit, component, engine, and visual tests
site/           Static GitHub Pages site (no build step)
docs/           Architecture and format reference
.github/        Workflows, templates, Dependabot, CodeQL, and ownership
build/          Brand icon sources and generated desktop icons
```

More detail is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and
[`docs/FORMATS.md`](docs/FORMATS.md).

## Release process

GitHub Actions builds and publishes releases from `v*` tags. Pushing a tag such as `v1.0.1` starts
a test run, packages the AppImage with the bundled engine, generates its checksum, and creates the
GitHub Release. The site is redeployed from `site/` on every push to `main`.

## Contributing

Issues and pull requests are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) and
[`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) first. Security reports should follow
[`SECURITY.md`](SECURITY.md).

## License

Transcodify is free software: you can redistribute it and/or modify it under the terms of the GNU
General Public License as published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version. The project notice is in [`NOTICE`](NOTICE) and the
full license text is in [`LICENSE`](LICENSE); the AppImage also ships `LICENSE`, `NOTICE`, and
[`THIRD-PARTY.md`](THIRD-PARTY.md) under its `resources` folder.

The bundled FFmpeg engine is licensed under the GPL; see [`THIRD-PARTY.md`](THIRD-PARTY.md) for
licenses, attribution, and the full component list.
