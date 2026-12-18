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
  return next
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
