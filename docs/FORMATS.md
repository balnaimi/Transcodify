# Supported formats

The bundled FFmpeg 8.1.4 build decides what Transcodify can read and write. Input support follows
FFmpeg, while the interface offers a curated set of 36 checked output targets.

## Video targets (22)

| Target ID    | Output                      |
| ------------ | --------------------------- |
| `mp4-h264`   | MP4 (H.264 + AAC)           |
| `mp4-h265`   | MP4 (H.265/HEVC + AAC)      |
| `mp4-av1`    | MP4 (AV1 + AAC)             |
| `mkv-h264`   | MKV (H.264 + AAC)           |
| `mkv-h265`   | MKV (H.265/HEVC + AAC)      |
| `mkv-av1`    | MKV (AV1 + Opus)            |
| `webm-vp9`   | WebM (VP9 + Opus)           |
| `webm-vp8`   | WebM (VP8 + Vorbis)         |
| `mov-prores` | MOV (ProRes + PCM)          |
| `mov-dnxhr`  | MOV (DNxHR + PCM)           |
| `mkv-ffv1`   | MKV (FFV1 + FLAC, lossless) |
| `avi-mpeg4`  | AVI (MPEG-4 + MP3)          |
| `avi-h264`   | AVI (H.264 + MP3)           |
| `mpg-mpeg2`  | MPEG-PS (MPEG-2 + MP2)      |
| `ts-h264`    | MPEG-TS (H.264 + AAC)       |
| `flv-h264`   | FLV (H.264 + AAC)           |
| `asf-wmv`    | WMV (WMV2 + WMA)            |
| `ogv-theora` | OGV (Theora + Vorbis)       |
| `3gp-h264`   | 3GP (H.264 + AAC)           |
| `gif`        | GIF (animated)              |
| `webp-anim`  | WebP (animated)             |
| `apng`       | APNG (animated)             |

## Audio targets (14)

| Target ID    | Output               |
| ------------ | -------------------- |
| `mp3`        | MP3                  |
| `m4a-aac`    | M4A (AAC)            |
| `m4a-alac`   | M4A (ALAC, lossless) |
| `flac`       | FLAC (lossless)      |
| `wav-pcm16`  | WAV (PCM 16-bit)     |
| `wav-pcm24`  | WAV (PCM 24-bit)     |
| `aiff`       | AIFF (PCM 16-bit)    |
| `opus`       | Opus                 |
| `ogg-vorbis` | OGG (Vorbis)         |
| `ac3`        | AC-3                 |
| `eac3`       | E-AC-3               |
| `mp2`        | MP2                  |
| `wma`        | WMA                  |
| `amr`        | AMR-NB               |

## Input coverage

The file picker accepts video, audio, and animated-image extensions including MP4, MKV, MOV, AVI,
WebM, FLV, WMV, MPG, MPEG, M2TS, TS, 3GP, OGV, VOB, M4V, MP3, M4A, AAC, FLAC, WAV, OGG, OGA, Opus,
WMA, AIFF, AC-3, E-AC-3, AMR, APE, WV, MPC, TTA, and GIF. Files are inspected with `ffprobe`, and
targets absent from the detected engine are hidden.

## Conversion modes

- **Quality:** lossless, high, balanced, and small.
- **Resolution:** keep the source, or target 2160p, 1440p, 1080p, 720p, 480p, or 360p without
  upscaling.
- **Framing:** keep the source aspect ratio or centre-crop to vertical 9:16.
- **Remux:** copy streams into another container without re-encoding when codecs are compatible.
- **Target size:** compute video bitrate from duration and encode in two passes with audio budget
  and peak limits.
- **Hardware:** auto (VAAPI, NVENC, AMF, QSV, VideoToolbox) or CPU only.
- **Presets:** WhatsApp, Telegram, YouTube, Reels/Shorts, TikTok, X, Discord, iPhone/iPad, Android,
  TV, car USB, lossless video archive, podcast, music, and FLAC audio archive.

The relevant definitions live in `src/main/ffmpeg/catalog.ts` and `src/shared/presets.ts`.
