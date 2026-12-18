import type { CodecFamily, EngineInfo, OutputTarget } from '../../shared/types'

// Output targets offered by the UI. Every entry is availability-checked against the
// detected engine, so a target only shows up when the bundled FFmpeg can build it.
// Labels are technical and identical in both UI languages.

interface TargetSpec {
  id: string
  group: 'video' | 'audio'
  label: string
  container: string
  extension: string
  videoEncoder: string | null
  family: CodecFamily | null
  audioEncoder: string | null
  lossless?: boolean
}

export const TARGET_SPECS: TargetSpec[] = [
  // --- Video ---------------------------------------------------------------
  {
    id: 'mp4-h264',
    group: 'video',
    label: 'MP4 (H.264 + AAC)',
    container: 'mp4',
    extension: 'mp4',
    videoEncoder: 'libx264',
    family: 'h264',
    audioEncoder: 'aac'
  },
  {
    id: 'mp4-h265',
    group: 'video',
    label: 'MP4 (H.265/HEVC + AAC)',
    container: 'mp4',
    extension: 'mp4',
    videoEncoder: 'libx265',
    family: 'hevc',
    audioEncoder: 'aac'
  },
  {
    id: 'mp4-av1',
    group: 'video',
    label: 'MP4 (AV1 + AAC)',
    container: 'mp4',
    extension: 'mp4',
    videoEncoder: 'libsvtav1',
    family: 'av1',
    audioEncoder: 'aac'
  },
  {
    id: 'mkv-h264',
    group: 'video',
    label: 'MKV (H.264 + AAC)',
    container: 'matroska',
    extension: 'mkv',
    videoEncoder: 'libx264',
    family: 'h264',
    audioEncoder: 'aac'
  },
  {
    id: 'mkv-h265',
    group: 'video',
    label: 'MKV (H.265/HEVC + AAC)',
    container: 'matroska',
    extension: 'mkv',
    videoEncoder: 'libx265',
    family: 'hevc',
    audioEncoder: 'aac'
  },
  {
    id: 'mkv-av1',
    group: 'video',
    label: 'MKV (AV1 + Opus)',
    container: 'matroska',
    extension: 'mkv',
    videoEncoder: 'libsvtav1',
    family: 'av1',
    audioEncoder: 'libopus'
  },
  {
    id: 'webm-vp9',
    group: 'video',
    label: 'WebM (VP9 + Opus)',
    container: 'webm',
    extension: 'webm',
    videoEncoder: 'libvpx-vp9',
    family: 'vp9',
    audioEncoder: 'libopus'
  },
  {
    id: 'webm-vp8',
    group: 'video',
    label: 'WebM (VP8 + Vorbis)',
    container: 'webm',
    extension: 'webm',
    videoEncoder: 'libvpx',
    family: 'vp8',
    audioEncoder: 'libvorbis'
  },
  {
    id: 'mov-prores',
    group: 'video',
    label: 'MOV (ProRes + PCM)',
    container: 'mov',
    extension: 'mov',
    videoEncoder: 'prores_ks',
    family: 'prores',
    audioEncoder: 'pcm_s16le'
  },
  {
    id: 'mov-dnxhr',
    group: 'video',
    label: 'MOV (DNxHR + PCM)',
    container: 'mov',
    extension: 'mov',
    videoEncoder: 'dnxhd',
    family: 'dnxhd',
    audioEncoder: 'pcm_s16le'
  },
  {
    id: 'mkv-ffv1',
    group: 'video',
    label: 'MKV (FFV1 + FLAC, lossless)',
    container: 'matroska',
    extension: 'mkv',
    videoEncoder: 'ffv1',
    family: 'ffv1',
    audioEncoder: 'flac',
    lossless: true
  },
  {
    id: 'avi-mpeg4',
    group: 'video',
    label: 'AVI (MPEG-4 + MP3)',
    container: 'avi',
    extension: 'avi',
    videoEncoder: 'libxvid',
    family: 'mpeg4',
    audioEncoder: 'libmp3lame'
  },
  {
    id: 'avi-h264',
    group: 'video',
    label: 'AVI (H.264 + MP3)',
    container: 'avi',
    extension: 'avi',
    videoEncoder: 'libx264',
    family: 'h264',
    audioEncoder: 'libmp3lame'
  },
  {
    id: 'mpg-mpeg2',
    group: 'video',
    label: 'MPEG-PS (MPEG-2 + MP2)',
    container: 'mpeg',
    extension: 'mpg',
    videoEncoder: 'mpeg2video',
    family: 'mpeg2',
    audioEncoder: 'mp2'
  },
  {
    id: 'ts-h264',
    group: 'video',
    label: 'MPEG-TS (H.264 + AAC)',
    container: 'mpegts',
    extension: 'ts',
    videoEncoder: 'libx264',
    family: 'h264',
    audioEncoder: 'aac'
  },
  {
    id: 'flv-h264',
    group: 'video',
    label: 'FLV (H.264 + AAC)',
    container: 'flv',
    extension: 'flv',
    videoEncoder: 'libx264',
    family: 'h264',
    audioEncoder: 'aac'
  },
  {
    id: 'asf-wmv',
    group: 'video',
    label: 'WMV (WMV2 + WMA)',
    container: 'asf',
    extension: 'wmv',
    videoEncoder: 'wmv2',
    family: 'wmv2',
    audioEncoder: 'wmav2'
  },
  {
    id: 'ogv-theora',
    group: 'video',
    label: 'OGV (Theora + Vorbis)',
    container: 'ogg',
    extension: 'ogv',
    videoEncoder: 'libtheora',
    family: 'theora',
    audioEncoder: 'libvorbis'
  },
  {
    id: '3gp-h264',
    group: 'video',
    label: '3GP (H.264 + AAC)',
    container: '3gp',
    extension: '3gp',
    videoEncoder: 'libx264',
    family: 'h264',
    audioEncoder: 'aac'
  },
  {
    id: 'gif',
    group: 'video',
    label: 'GIF (animated)',
    container: 'gif',
    extension: 'gif',
    videoEncoder: 'gif',
    family: 'gif',
    audioEncoder: null
  },
  {
    id: 'webp-anim',
    group: 'video',
    label: 'WebP (animated)',
    container: 'webp',
    extension: 'webp',
    videoEncoder: 'libwebp_anim',
    family: 'webp',
    audioEncoder: null
  },
  {
    id: 'apng',
    group: 'video',
    label: 'APNG (animated)',
    container: 'apng',
    extension: 'png',
    videoEncoder: 'apng',
    family: 'apng',
    audioEncoder: null
  },

  // --- Audio ---------------------------------------------------------------
  {
    id: 'mp3',
    group: 'audio',
    label: 'MP3',
    container: 'mp3',
    extension: 'mp3',
    videoEncoder: null,
    family: null,
    audioEncoder: 'libmp3lame'
  },
  {
    id: 'm4a-aac',
    group: 'audio',
    label: 'M4A (AAC)',
    container: 'ipod',
    extension: 'm4a',
    videoEncoder: null,
    family: null,
    audioEncoder: 'aac'
  },
  {
    id: 'm4a-alac',
    group: 'audio',
    label: 'M4A (ALAC, lossless)',
    container: 'ipod',
    extension: 'm4a',
    videoEncoder: null,
    family: null,
    audioEncoder: 'alac',
    lossless: true
  },
  {
    id: 'flac',
    group: 'audio',
    label: 'FLAC (lossless)',
    container: 'flac',
    extension: 'flac',
    videoEncoder: null,
    family: null,
    audioEncoder: 'flac',
    lossless: true
  },
  {
    id: 'wav-pcm16',
    group: 'audio',
    label: 'WAV (PCM 16-bit)',
    container: 'wav',
    extension: 'wav',
    videoEncoder: null,
    family: null,
    audioEncoder: 'pcm_s16le',
    lossless: true
  },
  {
    id: 'wav-pcm24',
    group: 'audio',
    label: 'WAV (PCM 24-bit)',
    container: 'wav',
    extension: 'wav',
    videoEncoder: null,
    family: null,
    audioEncoder: 'pcm_s24le',
    lossless: true
  },
  {
    id: 'aiff',
    group: 'audio',
    label: 'AIFF (PCM 16-bit)',
    container: 'aiff',
    extension: 'aiff',
    videoEncoder: null,
    family: null,
    audioEncoder: 'pcm_s16be',
    lossless: true
  },
  {
    id: 'opus',
    group: 'audio',
    label: 'Opus',
    container: 'opus',
    extension: 'opus',
    videoEncoder: null,
    family: null,
    audioEncoder: 'libopus'
  },
  {
    id: 'ogg-vorbis',
    group: 'audio',
    label: 'OGG (Vorbis)',
    container: 'ogg',
    extension: 'ogg',
    videoEncoder: null,
    family: null,
    audioEncoder: 'libvorbis'
  },
  {
    id: 'ac3',
    group: 'audio',
    label: 'AC-3',
    container: 'ac3',
    extension: 'ac3',
    videoEncoder: null,
    family: null,
    audioEncoder: 'ac3'
  },
  {
    id: 'eac3',
    group: 'audio',
    label: 'E-AC-3',
    container: 'eac3',
    extension: 'eac3',
    videoEncoder: null,
    family: null,
    audioEncoder: 'eac3'
  },
  {
    id: 'mp2',
    group: 'audio',
    label: 'MP2',
    container: 'mp2',
    extension: 'mp2',
    videoEncoder: null,
    family: null,
    audioEncoder: 'mp2'
  },
  {
    id: 'wma',
    group: 'audio',
    label: 'WMA',
    container: 'asf',
    extension: 'wma',
    videoEncoder: null,
    family: null,
    audioEncoder: 'wmav2'
  },
  {
    id: 'amr',
    group: 'audio',
    label: 'AMR-NB',
    container: 'amr',
    extension: 'amr',
    videoEncoder: null,
    family: null,
    audioEncoder: 'libopencore_amrnb'
  }
]

function has(list: string[], name: string | null): boolean {
  return name === null || list.includes(name)
}

/** Filter the catalog down to what the detected engine can actually produce. */
export function resolveTargets(engine: EngineInfo): OutputTarget[] {
  return TARGET_SPECS.map((spec) => ({
    id: spec.id,
    group: spec.group,
    label: spec.label,
    container: spec.container,
    extension: spec.extension,
    videoEncoder: spec.videoEncoder,
    family: spec.family,
    audioEncoder: spec.audioEncoder,
    lossless: spec.lossless === true,
    available:
      has(engine.videoEncoders, spec.videoEncoder) &&
      has(engine.audioEncoders, spec.audioEncoder) &&
      (engine.muxers.length === 0 || engine.muxers.includes(spec.container))
  }))
}

export function findTarget(engine: EngineInfo, id: string): OutputTarget | null {
  return resolveTargets(engine).find((t) => t.id === id && t.available) ?? null
}

/**
 * Container/codec compatibility used by the remux ("copy, no re-encode") option.
 * `*` means the container accepts anything the muxer can carry.
 */
const CONTAINER_CODECS: Record<string, { video: string[] | '*'; audio: string[] | '*' }> = {
  mp4: {
    video: ['h264', 'hevc', 'mpeg4', 'av1', 'vp9', 'mjpeg'],
    audio: ['aac', 'mp3', 'ac3', 'eac3', 'alac', 'opus']
  },
  mov: {
    video: ['h264', 'hevc', 'mpeg4', 'prores', 'dnxhd', 'mjpeg', 'av1'],
    audio: ['aac', 'mp3', 'ac3', 'eac3', 'alac', 'pcm_s16le', 'pcm_s24le', 'pcm_s16be']
  },
  matroska: { video: '*', audio: '*' },
  webm: { video: ['vp8', 'vp9', 'av1'], audio: ['opus', 'vorbis'] },
  avi: {
    video: ['mpeg4', 'h264', 'mjpeg', 'mpeg2video', 'msmpeg4v3'],
    audio: ['mp3', 'ac3', 'pcm_s16le', 'mp2']
  },
  mpegts: {
    video: ['h264', 'hevc', 'mpeg2video', 'mpeg1video'],
    audio: ['aac', 'mp3', 'ac3', 'eac3', 'mp2']
  },
  mpeg: {
    video: ['mpeg1video', 'mpeg2video'],
    audio: ['mp2', 'mp3', 'ac3']
  },
  asf: { video: ['wmv1', 'wmv2', 'wmv3', 'msmpeg4v3'], audio: ['wmav1', 'wmav2', 'mp3'] },
  flv: { video: ['h264', 'flv1'], audio: ['aac', 'mp3'] },
  ogg: { video: ['theora'], audio: ['vorbis', 'opus', 'flac'] },
  '3gp': { video: ['h263', 'h264', 'mpeg4'], audio: ['aac', 'amr_nb'] },
  ipod: { video: ['h264', 'mpeg4'], audio: ['aac', 'alac'] },
  mp3: { video: [], audio: ['mp3'] },
  flac: { video: [], audio: ['flac'] },
  wav: { video: [], audio: ['pcm_s16le', 'pcm_s24le', 'pcm_s16be'] },
  aiff: { video: [], audio: ['pcm_s16be', 'pcm_s16le', 'pcm_s24be'] },
  opus: { video: [], audio: ['opus'] },
  ac3: { video: [], audio: ['ac3'] },
  eac3: { video: [], audio: ['eac3'] },
  mp2: { video: [], audio: ['mp2'] },
  amr: { video: [], audio: ['amr_nb'] }
}

function codecAllowed(allowed: string[] | '*' | undefined, codec: string | undefined): boolean {
  if (!codec) return true
  if (allowed === undefined) return false
  if (allowed === '*') return true
  return allowed.includes(codec)
}

/**
 * True when the media can be repackaged into the target container without
 * touching the streams.
 */
export function canRemux(target: OutputTarget, media: MediaInfoLike | null): boolean {
  if (!media) return false
  const rules = CONTAINER_CODECS[target.container]
  if (!rules) return false
  if (target.group === 'audio' && !media.audio) return false
  if (target.group === 'video' && !media.video) return false
  if (target.group === 'audio') return codecAllowed(rules.audio, media.audio?.codec)
  const videoOk = codecAllowed(rules.video, media.video?.codec)
  const audioOk = !media.audio || codecAllowed(rules.audio, media.audio.codec)
  return videoOk && audioOk
}

interface MediaInfoLike {
  video: { codec: string } | null
  audio: { codec: string } | null
}
