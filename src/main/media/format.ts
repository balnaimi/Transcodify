import type { MediaInfo } from '../../shared/types'

// Pure helpers for the built-in player: MIME types, byte ranges, and whether
// Chromium (the renderer's media stack) can play a probed file at all.

const SCHEME = 'transcodify-media'

const MIME_BY_EXTENSION: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  ts: 'video/mp2t',
  m2ts: 'video/mp2t',
  mpg: 'video/mpeg',
  mpeg: 'video/mpeg',
  vob: 'video/mpeg',
  flv: 'video/x-flv',
  wmv: 'video/x-ms-wmv',
  asf: 'video/x-ms-asf',
  ogv: 'video/ogg',
  '3gp': 'video/3gpp',
  gif: 'image/gif',
  webp: 'image/webp',
  apng: 'image/apng',
  png: 'image/png',
  mp3: 'audio/mpeg',
  mp2: 'audio/mpeg',
  m4a: 'audio/mp4',
  m4b: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  aiff: 'audio/aiff',
  aif: 'audio/aiff',
  ac3: 'audio/ac3',
  eac3: 'audio/eac3',
  wma: 'audio/x-ms-wma',
  amr: 'audio/amr',
  mka: 'audio/x-matroska'
}

/** Best-effort MIME type for a media file, used by the custom protocol. */
export function mimeFor(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() ?? ''
  return MIME_BY_EXTENSION[ext] ?? 'application/octet-stream'
}

export function extensionOf(filePath: string): string {
  const match = /\.([^.\\/]+)$/.exec(filePath)
  return match ? match[1].toLowerCase() : ''
}

// Kept deliberately close to what Electron's Chromium build demuxes (it ships a
// full FFmpeg, so it plays Matroska/H.264 and MPEG-TS, unlike plain Chrome). The
// player still handles an element error by falling back to a generated clip, so a
// wrong guess here only costs that fallback.
const PREVIEWABLE_EXTENSIONS = new Set([
  'mp4',
  'm4v',
  'mov',
  'm4a',
  'mkv',
  'webm',
  'ts',
  'm2ts',
  'mts',
  '3gp',
  'ogv',
  'ogg',
  'oga',
  'opus',
  'mp3',
  'flac',
  'wav',
  'gif',
  'webp',
  'png'
])

const PREVIEWABLE_VIDEO_CODECS = new Set(['h264', 'vp8', 'vp9', 'av1', 'theora'])
const PREVIEWABLE_AUDIO_CODECS = new Set([
  'aac',
  'mp3',
  'opus',
  'vorbis',
  'flac',
  'alac',
  'pcm_s16le',
  'pcm_s24le',
  'pcm_u8'
])

export type PreviewBlockReason = 'missing' | 'container' | 'video-codec' | 'audio-codec'

export interface PreviewSupport {
  playable: boolean
  reason: PreviewBlockReason | null
}

/**
 * Whether the built-in Chromium player can show this file. Matroska is reported as
 * "matroska,webm" by ffprobe for both containers, so the extension decides.
 */
export function previewSupport(
  media: Pick<MediaInfo, 'name' | 'video' | 'audio'> | null
): PreviewSupport {
  if (!media) return { playable: false, reason: 'missing' }
  const extension = extensionOf(media.name)
  if (!PREVIEWABLE_EXTENSIONS.has(extension)) return { playable: false, reason: 'container' }
  if (media.video && !PREVIEWABLE_VIDEO_CODECS.has(media.video.codec)) {
    return { playable: false, reason: 'video-codec' }
  }
  if (media.audio && !PREVIEWABLE_AUDIO_CODECS.has(media.audio.codec)) {
    return { playable: false, reason: 'audio-codec' }
  }
  return { playable: true, reason: null }
}

export interface ByteRange {
  start: number
  end: number
}

/**
 * Parse a single `Range: bytes=start-end` header against a known size. Returns null
 * when the header is absent or not satisfiable in a way we can serve.
 */
export function parseRange(header: string | null, size: number): ByteRange | null {
  if (!header) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match) return null
  const [, rawStart, rawEnd] = match
  if (rawStart === '' && rawEnd === '') return null
  if (size <= 0) return null

  let start: number
  let end: number
  if (rawStart === '') {
    // Suffix range: the last N bytes.
    const length = Number(rawEnd)
    if (!Number.isFinite(length) || length <= 0) return null
    start = Math.max(0, size - length)
    end = size - 1
  } else {
    start = Number(rawStart)
    end = rawEnd === '' ? size - 1 : Number(rawEnd)
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null
  if (start < 0 || start >= size) return null
  end = Math.min(end, size - 1)
  if (end < start) return null
  return { start, end }
}

/** URL for the custom protocol. The path is base64url encoded so Arabic names,
 *  spaces, `%`, `#`, `?` and friends survive untouched. */
export function encodeMediaUrl(filePath: string): string {
  return `${SCHEME}://local/${Buffer.from(filePath, 'utf8').toString('base64url')}`
}

export function decodeMediaUrl(url: string): string | null {
  const prefix = `${SCHEME}://local/`
  if (!url.startsWith(prefix)) return null
  try {
    const encoded = url.slice(prefix.length).split(/[?#]/)[0]
    const decoded = Buffer.from(encoded, 'base64url').toString('utf8')
    return decoded.length > 0 ? decoded : null
  } catch {
    return null
  }
}

export const MEDIA_SCHEME = SCHEME
