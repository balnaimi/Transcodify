# Third-party notices

Transcodify itself is licensed under **CC BY-NC-SA 4.0** (see [`LICENSE`](LICENSE)). It bundles
and uses the following third-party components, which keep their own licenses.

## Bundled FFmpeg engine

- **FFmpeg 8.1.4** — <https://ffmpeg.org> — licensed under the **GNU GPL v3** (the build enables
  GPL components such as libx264, libx265, libxvid, libvpx, libsvtav1, libopus and libmp3lame).
- Build source: FFmpeg-Builds, release `autobuild-2026-12-18-12-47`
  (`ffmpeg-n8.1.4-43-gfc652537fd-linux64-gpl-shared-8.1`), fetched and checksum-verified by
  `scripts/fetch-ffmpeg.mjs`.
- The engine ships unmodified inside the AppImage under `resources/ffmpeg`, together with its
  license texts. Corresponding source code is available from <https://ffmpeg.org/download.html>
  and <https://github.com/FFmpeg-Builds/FFmpeg-Builds>.
- The application invokes FFmpeg as a separate process; the application itself remains under its
  own non-commercial share-alike license.

## Runtime and libraries

| Component              | License     | Use                       |
| ---------------------- | ----------- | ------------------------- |
| Electron               | MIT         | Desktop shell             |
| React, React DOM       | MIT         | User interface            |
| i18next, react-i18next | MIT         | Localization runtime      |
| Sora                   | SIL OFL 1.1 | Display typeface          |
| Inter                  | SIL OFL 1.1 | Latin interface typeface  |
| Noto Sans Arabic       | SIL OFL 1.1 | Arabic interface typeface |

The website in `site/` embeds local copies of the Sora, Inter, and Noto Sans Arabic font files and
their license texts under `site/assets/fonts/`.

## Images

The application icon and website artwork were created for Transcodify from the vector source in
`build/icon.svg`.

## Notes

- No third-party source code is modified. Full license texts ship with the npm packages and inside
  the AppImage.
- At runtime, Transcodify performs no network access except the optional update check against the
  GitHub Releases API.
