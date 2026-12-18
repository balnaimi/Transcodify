import type {
  AspectMode,
  ConvertOptions,
  JobKind,
  OutputTarget,
  QualityPreset,
  ResolutionPreset
} from './types'
import { hasAudioStream, hasVideoStream } from './media'

// One-click conversion presets: device/platform targets with sensible numbers, so a
// user does not have to know what bitrate WhatsApp accepts.

export interface Preset {
  id: string
  group: 'social' | 'device' | 'audio' | 'archive'
  /** Output target id from the catalog. */
  targetId: string
  quality: QualityPreset
  resolution: ResolutionPreset
  /** Exact size goal in megabytes, null to keep the quality preset. */
  sizeTargetMb: number | null
  aspect: AspectMode
}

export const PRESETS: Preset[] = [
  {
    id: 'whatsapp',
    group: 'social',
    targetId: 'mp4-h264',
    quality: 'balanced',
    resolution: '720',
    sizeTargetMb: 15,
    aspect: 'source'
  },
  {
    id: 'telegram',
    group: 'social',
    targetId: 'mp4-h264',
    quality: 'high',
    resolution: 'source',
    sizeTargetMb: null,
    aspect: 'source'
  },
  {
    id: 'youtube',
    group: 'social',
    targetId: 'mp4-h264',
    quality: 'high',
    resolution: '1080',
    sizeTargetMb: null,
    aspect: 'source'
  },
  {
    id: 'reels',
    group: 'social',
    targetId: 'mp4-h264',
    quality: 'high',
    resolution: '1080',
    sizeTargetMb: null,
    aspect: 'vertical'
  },
  {
    id: 'tiktok',
    group: 'social',
    targetId: 'mp4-h264',
    quality: 'balanced',
    resolution: '1080',
    sizeTargetMb: null,
    aspect: 'vertical'
  },
  {
    id: 'x',
    group: 'social',
    targetId: 'mp4-h264',
    quality: 'balanced',
    resolution: '720',
    sizeTargetMb: null,
    aspect: 'source'
  },
  {
    id: 'discord',
    group: 'social',
    targetId: 'mp4-h264',
    quality: 'balanced',
    resolution: '720',
    sizeTargetMb: 10,
    aspect: 'source'
  },
  {
    id: 'iphone',
    group: 'device',
    targetId: 'mp4-h264',
    quality: 'high',
    resolution: 'source',
    sizeTargetMb: null,
    aspect: 'source'
  },
  {
    id: 'android',
    group: 'device',
    targetId: 'mp4-h264',
    quality: 'balanced',
    resolution: '1080',
    sizeTargetMb: null,
    aspect: 'source'
  },
  {
    id: 'tv',
    group: 'device',
    targetId: 'mp4-h264',
    quality: 'high',
    resolution: 'source',
    sizeTargetMb: null,
    aspect: 'source'
  },
  {
    id: 'car',
    group: 'device',
    targetId: 'mp4-h264',
    quality: 'balanced',
    resolution: '720',
    sizeTargetMb: null,
    aspect: 'source'
  },
  {
    id: 'archive-video',
    group: 'archive',
    targetId: 'mkv-ffv1',
    quality: 'lossless',
    resolution: 'source',
    sizeTargetMb: null,
    aspect: 'source'
  },
  {
    id: 'podcast',
    group: 'audio',
    targetId: 'mp3',
    quality: 'small',
    resolution: 'source',
    sizeTargetMb: null,
    aspect: 'source'
  },
  {
    id: 'music',
    group: 'audio',
    targetId: 'm4a-aac',
    quality: 'high',
    resolution: 'source',
    sizeTargetMb: null,
    aspect: 'source'
  },
  {
    id: 'archive-audio',
    group: 'audio',
    targetId: 'flac',
    quality: 'lossless',
    resolution: 'source',
    sizeTargetMb: null,
    aspect: 'source'
  }
]

export function presetById(id: string | null): Preset | null {
  if (!id) return null
  return PRESETS.find((preset) => preset.id === id) ?? null
}

/**
 * Presets that can actually be produced for this kind of file: a video preset needs a
 * video stream, an audio preset needs an audio stream, and the target must exist.
 */
export function presetsForKind(targets: OutputTarget[], kind: JobKind): Preset[] {
  if (kind === 'unknown') return PRESETS
  return PRESETS.filter((preset) => {
    const target = targets.find((item) => item.id === preset.targetId)
    if (!target || !target.available) return false
    if (target.group === 'video') return hasVideoStream(kind)
    return hasAudioStream(kind)
  })
}

/** Apply a preset on top of the current options. */
export function applyPreset(options: ConvertOptions, preset: Preset): ConvertOptions {
  return {
    ...options,
    targetId: preset.targetId,
    quality: preset.quality,
    resolution: preset.resolution,
    sizeTargetMb: preset.sizeTargetMb,
    aspect: preset.aspect,
    presetId: preset.id
  }
}

/** Which preset (if any) matches the current options exactly. */
export function matchPreset(options: ConvertOptions): string | null {
  const match = PRESETS.find(
    (preset) =>
      preset.targetId === options.targetId &&
      preset.quality === options.quality &&
      preset.resolution === options.resolution &&
      preset.sizeTargetMb === options.sizeTargetMb &&
      preset.aspect === options.aspect
  )
  return match ? match.id : null
}
