import type { ConvertOptions, JobKind, MediaInfo, OutputTarget } from './types'

// Pure helpers shared by the main process and the renderer: what a source file
// contains, and which conversion settings apply to it.

/** Classify a probed file so the UI can show only the settings that matter. */
export function jobKind(media: MediaInfo | null): JobKind {
  if (!media) return 'unknown'
  if (media.video) return media.audio ? 'video' : 'video-only'
  if (media.audio) return 'audio'
  return 'unknown'
}

export function isAudioKind(kind: JobKind): boolean {
  return kind === 'audio'
}

export function hasVideoStream(kind: JobKind): boolean {
  return kind === 'video' || kind === 'video-only'
}

export function hasAudioStream(kind: JobKind): boolean {
  return kind === 'video' || kind === 'audio'
}

/** Containers that reliably carry more than one audio stream in the UI targets. */
const MULTI_AUDIO_CONTAINERS = new Set(['mp4', 'mov', 'matroska', 'webm', 'mpegts'])

/** Containers where subtitle streams can be copied without conversion. */
const SUBTITLE_COPY_CONTAINERS = new Set(['matroska'])

/** Containers where text subtitles are converted to a supported text format. */
const SUBTITLE_TEXT_CONTAINERS = new Set(['mp4', 'mov', 'webm'])

/** Text subtitle codecs that can be converted to mov_text or WebVTT. */
const TEXT_SUBTITLE_CODECS = new Set(['subrip', 'srt', 'ass', 'ssa', 'mov_text', 'webvtt', 'text'])

/** True when the target can carry more than one audio stream. */
export function supportsMultipleAudioTracks(target: OutputTarget): boolean {
  return (
    target.group === 'video' &&
    target.audioEncoder !== null &&
    MULTI_AUDIO_CONTAINERS.has(target.container)
  )
}

/** How the target handles subtitles: not at all, copy as-is, or convert text. */
export function subtitleSupport(target: OutputTarget): 'none' | 'copy' | 'text' {
  if (target.group !== 'video') return 'none'
  if (SUBTITLE_COPY_CONTAINERS.has(target.container)) return 'copy'
  if (SUBTITLE_TEXT_CONTAINERS.has(target.container)) return 'text'
  return 'none'
}

/** Encoder name passed to `-c:s` for the target, or null when unsupported. */
export function subtitleEncoder(target: OutputTarget): string | null {
  if (target.container === 'matroska') return 'copy'
  if (target.container === 'mp4' || target.container === 'mov') return 'mov_text'
  if (target.container === 'webm') return 'webvtt'
  return null
}

/** Codecs that can be converted to the text subtitle output the target supports. */
export function isTextSubtitleCodec(codec: string): boolean {
  return TEXT_SUBTITLE_CODECS.has(codec.toLowerCase())
}

function finiteNonNegative(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

/** True for a non-negative integer media stream index. */
export function isTrackIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

/**
 * Fill defaults for newly added conversion options and drop combinations the target
 * cannot honour. The plan also calls this so restored or hand-edited options remain
 * safe.
 */
export function normalizeConvertOptions(
  options: ConvertOptions,
  target: OutputTarget
): ConvertOptions {
  const legacy = options as ConvertOptions & { keepSubtitles?: boolean }
  const audioTracks =
    options.audioTracks === 'all' || isTrackIndex(options.audioTracks)
      ? options.audioTracks
      : 'first'
  const subtitleTracks =
    options.subtitleTracks === 'all' || isTrackIndex(options.subtitleTracks)
      ? options.subtitleTracks
      : options.subtitleTracks === 'none'
        ? 'none'
        : legacy.keepSubtitles === true
          ? 'all'
          : 'none'
  const next: ConvertOptions = {
    ...options,
    audioTracks,
    subtitleTracks,
    trimStartSec: finiteNonNegative(options.trimStartSec),
    trimEndSec: finiteNonNegative(options.trimEndSec),
    normalizeAudio: options.normalizeAudio === true,
    rotate:
      options.rotate === 90 || options.rotate === 180 || options.rotate === 270
        ? options.rotate
        : 0,
    hdrMode: options.hdrMode === 'sdr' ? 'sdr' : 'auto'
  }
  delete (next as ConvertOptions & { keepSubtitles?: unknown }).keepSubtitles

  if (!supportsMultipleAudioTracks(target) && next.audioTracks === 'all') next.audioTracks = 'first'
  if (target.audioEncoder === null) next.audioTracks = 'first'
  if (target.group !== 'video' || target.videoEncoder === null) next.rotate = 0
  if (target.audioEncoder === null) next.normalizeAudio = false
  if (subtitleSupport(target) === 'none' || target.group !== 'video') next.subtitleTracks = 'none'

  return next
}

export interface TrimWindow {
  /** Seconds removed from the beginning of the source. */
  startSec: number
  /** Trimmed duration in seconds, or null when the source duration is unknown. */
  durationSec: number | null
  /** True when at least one side of the range was actually trimmed. */
  applied: boolean
}

/** Resolve the effective trim range, ignoring ranges that are empty or invalid. */
export function trimWindow(
  sourceDurationSec: number,
  options: Pick<ConvertOptions, 'trimStartSec' | 'trimEndSec'>
): TrimWindow {
  const total = Number.isFinite(sourceDurationSec) && sourceDurationSec > 0 ? sourceDurationSec : 0
  const requestedStart = finiteNonNegative(options.trimStartSec) ?? 0
  let start = total > 0 ? Math.min(requestedStart, total) : requestedStart
  const requestedEnd = finiteNonNegative(options.trimEndSec)
  let end = requestedEnd ?? (total > 0 ? total : null)
  if (end !== null && total > 0) end = Math.min(end, total)

  if (end !== null && end <= start) {
    return { startSec: 0, durationSec: total > 0 ? total : null, applied: false }
  }

  const applied =
    start > 0.0005 ||
    (end !== null && total > 0 && end < total - 0.0005) ||
    (end !== null && total === 0)

  if (!applied) return { startSec: 0, durationSec: total > 0 ? total : null, applied: false }

  const durationSec = end !== null ? Math.max(0, end - start) : total > 0 ? total - start : null
  if (start < 0.0005) start = 0
  return { startSec: start, durationSec, applied: true }
}

/** Duration used for progress, ETA and target-size bitrate maths. */
export function effectiveDuration(sourceDurationSec: number, options: ConvertOptions): number {
  const trim = trimWindow(sourceDurationSec, options)
  if (trim.applied && trim.durationSec !== null) return trim.durationSec
  return sourceDurationSec > 0 ? sourceDurationSec : 0
}

const DEFAULT_VIDEO_TARGET = 'mp4-h264'
const DEFAULT_AUDIO_TARGET = 'mp3'

/** Output targets that can be produced from a file of this kind. */
export function targetsForKind(targets: OutputTarget[], kind: JobKind): OutputTarget[] {
  if (kind === 'audio') return targets.filter((target) => target.group === 'audio')
  return targets
}

/** Sensible default target for a file kind (audio files never default to a video container). */
export function defaultTargetId(targets: OutputTarget[], kind: JobKind): string {
  const pool = targetsForKind(targets, kind).filter((target) => target.available)
  if (pool.length === 0) return ''
  const preferred = kind === 'audio' ? DEFAULT_AUDIO_TARGET : DEFAULT_VIDEO_TARGET
  return (pool.find((target) => target.id === preferred) ?? pool[0]).id
}

export function isTargetCompatible(target: OutputTarget | undefined, kind: JobKind): boolean {
  if (!target) return false
  if (kind === 'audio') return target.group === 'audio'
  return true
}

/**
 * Make an option set valid for a file kind: audio sources cannot pick a video
 * container and keep no resolution override.
 */
export function adaptOptions(
  options: ConvertOptions,
  kind: JobKind,
  targets: OutputTarget[]
): ConvertOptions {
  const next: ConvertOptions = { ...options }
  const current = targets.find((target) => target.id === options.targetId)
  if (!isTargetCompatible(current, kind)) next.targetId = defaultTargetId(targets, kind)
  if (kind === 'audio') next.resolution = 'source'
  const selected = targets.find((target) => target.id === next.targetId)
  const normalized = selected ? normalizeConvertOptions(next, selected) : next
  if (!hasAudioStream(kind)) {
    normalized.audioTracks = 'first'
    normalized.normalizeAudio = false
  }
  if (!hasVideoStream(kind)) {
    normalized.subtitleTracks = 'none'
    normalized.rotate = 0
    normalized.hdrMode = 'auto'
  }
  return normalized
}

/** Targets offered when several files are selected together. */
export function targetsForKinds(targets: OutputTarget[], kinds: JobKind[]): OutputTarget[] {
  if (kinds.length === 0) return targets
  if (kinds.every((kind) => kind === 'audio')) {
    return targets.filter((target) => target.group === 'audio')
  }
  return targets
}

/**
 * Changing the output format only makes sense when the whole selection is of one
 * media kind: an audio file can never take a video container.
 */
export function selectionAllowsTargetChange(kinds: JobKind[]): boolean {
  if (kinds.length === 0) return true
  const allAudio = kinds.every((kind) => kind === 'audio')
  const allVideo = kinds.every((kind) => hasVideoStream(kind))
  return allAudio || allVideo
}

/** True when at least one selected file has a video stream (resolution matters). */
export function selectionHasVideo(kinds: JobKind[]): boolean {
  if (kinds.length === 0) return true
  return kinds.some((kind) => hasVideoStream(kind))
}
