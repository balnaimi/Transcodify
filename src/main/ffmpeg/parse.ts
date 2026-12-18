import type { MediaInfo, MediaStreamInfo } from '../../shared/types'
import { pixelFormatBitDepth } from '../../shared/color'

// Pure parsing helpers for ffmpeg/ffprobe output. No Electron imports here so the
// logic stays unit-testable.

export interface EncoderLists {
  video: string[]
  audio: string[]
  subtitle: string[]
}

/** Parse `ffmpeg -encoders` output into encoder names per media type. */
export function parseEncoders(stdout: string): EncoderLists {
  const out: EncoderLists = { video: [], audio: [], subtitle: [] }
  for (const line of stdout.split('\n')) {
    const m = /^\s([VAS])\S{5}\s+([A-Za-z0-9_][A-Za-z0-9_.-]*)(\s|$)/.exec(line)
    if (!m) continue
    const [, kind, name] = m
    if (kind === 'V') out.video.push(name)
    else if (kind === 'A') out.audio.push(name)
    else out.subtitle.push(name)
  }
  return out
}

/** Parse `ffmpeg -formats` output into the list of muxer names. */
export function parseMuxers(stdout: string): string[] {
  const lines = stdout.split('\n')
  const sep = lines.findIndex((l) => /^\s*--\s*$/.test(l))
  const body = sep === -1 ? lines : lines.slice(sep + 1)
  const names: string[] = []
  for (const line of body) {
    const flags = line.slice(1, 4)
    if (!flags.includes('E')) continue
    const name = line.slice(4).trim().split(/\s+/)[0]
    if (name && /^[A-Za-z0-9_]/.test(name)) names.push(name)
  }
  return names
}

/** Parse `ffmpeg -hwaccels` output into a list of method names. */
export function parseHwaccels(stdout: string): string[] {
  return stdout
    .split('\n')
    .slice(1)
    .map((l) => l.trim())
    .filter(Boolean)
}

/** Extract the version token from the first line of `ffmpeg -version`. */
export function parseVersion(stdout: string): string {
  const m = /^ffmpeg version (\S+)/.exec(stdout.trim())
  return m ? m[1] : ''
}

export interface ProgressTick {
  frame: number | null
  fps: number | null
  outTimeSec: number | null
  totalSizeBytes: number | null
  speed: number | null
  done: boolean
}

function toNumber(value: string | undefined): number | null {
  if (value === undefined) return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/**
 * Parse one `-progress pipe:1` chunk (key=value lines). `speed` is reported as
 * "1.23x" or "N/A"; `out_time_us` is microseconds.
 */
export function parseProgressChunk(chunk: string): ProgressTick {
  const tick: ProgressTick = {
    frame: null,
    fps: null,
    outTimeSec: null,
    totalSizeBytes: null,
    speed: null,
    done: false
  }
  for (const line of chunk.split('\n')) {
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const key = line.slice(0, eq).trim()
    const value = line.slice(eq + 1).trim()
    switch (key) {
      case 'frame':
        tick.frame = toNumber(value)
        break
      case 'fps':
        tick.fps = toNumber(value)
        break
      case 'out_time_us':
        tick.outTimeSec = toNumber(value) === null ? null : (toNumber(value) as number) / 1e6
        break
      case 'out_time_ms':
        if (tick.outTimeSec === null) {
          const ms = toNumber(value)
          tick.outTimeSec = ms === null ? null : ms / 1e6
        }
        break
      case 'total_size':
        tick.totalSizeBytes = toNumber(value)
        break
      case 'speed': {
        const m = /^([\d.]+)x$/.exec(value)
        tick.speed = m ? Number(m[1]) : null
        break
      }
      case 'progress':
        tick.done = value === 'end'
        break
      default:
        break
    }
  }
  return tick
}

/** Parse a "30000/1001" style rational into a number. */
export function parseRational(value: string | undefined): number | null {
  if (!value) return null
  const [a, b] = value.split('/')
  const numerator = Number(a)
  const denominator = b === undefined ? 1 : Number(b)
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) return null
  return numerator / denominator
}

interface RawProbeStream {
  index?: number
  codec_type?: string
  codec_name?: string
  codec_long_name?: string
  profile?: string
  width?: number
  height?: number
  r_frame_rate?: string
  avg_frame_rate?: string
  pix_fmt?: string
  bits_per_raw_sample?: string
  color_range?: string
  color_space?: string
  color_transfer?: string
  color_primaries?: string
  sample_rate?: string
  channels?: number
  channel_layout?: string
  bit_rate?: string
  duration?: string
  tags?: Record<string, string>
  disposition?: Record<string, number>
}

interface RawProbe {
  streams?: RawProbeStream[]
  format?: {
    format_name?: string
    format_long_name?: string
    duration?: string
    bit_rate?: string
    size?: string
  }
}

function toInt(value: string | number | undefined): number | null {
  if (value === undefined) return null
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n) : null
}

function streamType(type: string | undefined): MediaStreamInfo['type'] {
  switch (type) {
    case 'video':
    case 'audio':
    case 'subtitle':
    case 'data':
    case 'attachment':
      return type
    default:
      return 'unknown'
  }
}

/** Convert one ffprobe stream object into our normalized shape. */
export function toStreamInfo(raw: RawProbeStream): MediaStreamInfo {
  const tags = raw.tags ?? {}
  return {
    index: raw.index ?? 0,
    type: streamType(raw.codec_type),
    codec: raw.codec_name ?? '',
    codecLong: raw.codec_long_name ?? '',
    profile: raw.profile ?? '',
    width: raw.width ?? null,
    height: raw.height ?? null,
    fps: parseRational(raw.avg_frame_rate) ?? parseRational(raw.r_frame_rate),
    pixelFormat: raw.pix_fmt ?? '',
    bitDepth:
      raw.codec_type === 'video'
        ? (toInt(raw.bits_per_raw_sample) ?? pixelFormatBitDepth(raw.pix_fmt ?? ''))
        : null,
    colorRange: raw.color_range ?? '',
    colorSpace: raw.color_space ?? '',
    colorTransfer: raw.color_transfer ?? '',
    colorPrimaries: raw.color_primaries ?? '',
    sampleRate: toInt(raw.sample_rate),
    channels: raw.channels ?? null,
    channelLayout: raw.channel_layout ?? '',
    bitRate: toInt(raw.bit_rate),
    language: tags.language ?? '',
    title: tags.title ?? '',
    isDefault: (raw.disposition?.default ?? 0) === 1,
    attachedPic: (raw.disposition?.attached_pic ?? 0) === 1
  }
}

/**
 * Convert a raw `ffprobe -print_format json` payload into a MediaInfo record.
 * Throws when the payload is not usable.
 */
export function toMediaInfo(raw: string, filePath: string, sizeBytes: number): MediaInfo {
  let parsed: RawProbe
  try {
    parsed = JSON.parse(raw) as RawProbe
  } catch {
    throw new Error('Unreadable ffprobe output')
  }
  const streams = (parsed.streams ?? []).map(toStreamInfo)
  const format = parsed.format ?? {}
  const durationSec = Number(format.duration ?? 0) || 0
  // A YouTube-style .m4a carries its cover as a video stream with the `attached_pic`
  // disposition: treating that as video made the app offer video conversions for
  // audio files (and then fail while trying to encode the cover).
  const videoStreams = streams.filter((s) => s.type === 'video')
  return {
    path: filePath,
    name: filePath.split(/[\\/]/).pop() ?? filePath,
    sizeBytes,
    durationSec,
    formatName: format.format_name ?? '',
    formatLongName: format.format_long_name ?? '',
    bitRate: toInt(format.bit_rate) ?? 0,
    streams,
    video: videoStreams.find((s) => !s.attachedPic) ?? null,
    audio: streams.find((s) => s.type === 'audio') ?? null,
    coverArt: videoStreams.find((s) => s.attachedPic) ?? null,
    subtitleCount: streams.filter((s) => s.type === 'subtitle').length,
    error: null
  }
}

/**
 * Estimate the realtime factor of an encode and the remaining seconds.
 * Returns null ETA when it cannot be computed yet.
 */
export function estimateEta(
  durationSec: number,
  outTimeSec: number,
  speed: number | null
): number | null {
  if (!speed || speed <= 0 || durationSec <= 0) return null
  const remaining = Math.max(0, durationSec - outTimeSec)
  return Math.round(remaining / speed)
}

/** Percentage of a job, clamped to 0..100. */
export function computePercent(durationSec: number, outTimeSec: number): number {
  if (durationSec <= 0) return 0
  return Math.max(0, Math.min(100, (outTimeSec / durationSec) * 100))
}

/**
 * Pick the most useful line out of ffmpeg's stderr for error reporting: the first
 * line that looks like a real failure, otherwise the last line, otherwise the
 * supplied fallback. ffmpeg often prints generic warnings after the actual error.
 */
export function pickErrorMessage(stderr: string, fallback = ''): string {
  const lines = stderr
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  const interesting = lines.find((line) =>
    /(error|invalid|cannot|can't|failed|unsupported|not supported|no such|unable|denied|unknown encoder)/i.test(
      line
    )
  )
  const chosen = interesting ?? lines[lines.length - 1] ?? fallback
  return chosen.slice(0, 300)
}
