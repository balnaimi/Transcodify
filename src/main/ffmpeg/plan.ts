import path from 'path'
import { SIZE_COMPENSATION, abrLimits, targetVideoBitrateKbps } from './bitrate'
import {
  effectiveDuration,
  isTextSubtitleCodec,
  normalizeConvertOptions,
  subtitleEncoder,
  subtitleSupport,
  trimWindow
} from '../../shared/media'
import { resolveVideoColor } from '../../shared/color'
import type {
  AccelKind,
  AudioTracksMode,
  ConvertOptions,
  EngineInfo,
  MediaInfo,
  OutputTarget,
  QualityPreset,
  ResolutionPreset,
  RotateMode
} from '../../shared/types'

// Command planning: turns a target + quality + detected engine into the exact
// ffmpeg argument vector. Pure (no filesystem access except the injected `exists`
// callback) so every mapping stays unit-testable.

export interface QualityLevel {
  /** CRF for x264/x265/AV1/VP9. 0 = lossless. */
  crf: number
  /** x264/x265 -preset */
  preset: string
  /** SVT-AV1 -preset (0..13, higher = faster) */
  svtPreset: string
  audioKbps: number
  /** VideoToolbox -q:v (1..100, higher = better) */
  vtQuality: number
  /** -q:v for MPEG-4/MPEG-2 style encoders (lower = better) */
  qscale: number
  /** ProRes profile index: 0 proxy, 1 LT, 2 SQ(422), 3 HQ(422 HQ), 4 4444 */
  proresProfile: string
}

export const QUALITY_LEVELS: Record<QualityPreset, QualityLevel> = {
  lossless: {
    crf: 0,
    preset: 'medium',
    svtPreset: '6',
    audioKbps: 0,
    vtQuality: 100,
    qscale: 1,
    proresProfile: '4'
  },
  high: {
    crf: 18,
    preset: 'slow',
    svtPreset: '4',
    audioKbps: 256,
    vtQuality: 75,
    qscale: 3,
    proresProfile: '3'
  },
  balanced: {
    crf: 23,
    preset: 'medium',
    svtPreset: '8',
    audioKbps: 192,
    vtQuality: 60,
    qscale: 5,
    proresProfile: '2'
  },
  small: {
    crf: 28,
    preset: 'fast',
    svtPreset: '10',
    audioKbps: 128,
    vtQuality: 45,
    qscale: 8,
    proresProfile: '0'
  }
}

const RESOLUTION_HEIGHTS: Record<ResolutionPreset, number | null> = {
  source: null,
  '2160': 2160,
  '1440': 1440,
  '1080': 1080,
  '720': 720,
  '480': 480,
  '360': 360
}

export function resolutionHeight(preset: ResolutionPreset): number | null {
  return RESOLUTION_HEIGHTS[preset] ?? null
}

/** Containers that benefit from an ISO-BMFF faststart move. */
const FASTSTART_CONTAINERS = new Set(['mp4', 'mov', 'ipod', '3gp'])
/** Haali/Apple-compatible HEVC tag for MP4-style containers. */
const HVC1_CONTAINERS = new Set(['mp4', 'mov', 'ipod'])
/** Containers that can carry an attached picture (cover art). */
const COVER_CONTAINERS = new Set(['mp3', 'ipod', 'mp4', 'mov', 'matroska', 'flac'])

const ROTATION_FILTERS: Record<RotateMode, string[]> = {
  0: [],
  90: ['transpose=clock'],
  180: ['transpose=clock', 'transpose=clock'],
  270: ['transpose=cclock']
}

/** Filters for the requested rotation; FFmpeg already applied source autorotation. */
function rotationFilters(rotate: RotateMode | undefined): string[] {
  if (rotate === 90 || rotate === 180 || rotate === 270) return ROTATION_FILTERS[rotate]
  return []
}

/**
 * Software HDR-to-SDR tone mapping plus removal of HDR-only frame side data so an
 * SDR output does not carry misleading HDR10 or dynamic metadata.
 */
const TONE_MAP_FILTER =
  'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,' +
  'sidedata=mode=delete:type=MASTERING_DISPLAY_METADATA,' +
  'sidedata=mode=delete:type=CONTENT_LIGHT_LEVEL,' +
  'sidedata=mode=delete:type=DYNAMIC_HDR_PLUS,' +
  'sidedata=mode=delete:type=DOVI_METADATA,' +
  'sidedata=mode=delete:type=DOVI_RPU_BUFFER'

function videoMap(media: MediaInfo | null): string {
  return media?.video ? `0:${media.video.index}` : '0:v:0?'
}

/** Explicit `-map` destinations for the selected audio streams. */
function audioMaps(media: MediaInfo | null, mode: AudioTracksMode): string[] {
  if (!media) return ['0:a:0?']
  const audioStreams = media.streams.filter((stream) => stream.type === 'audio')
  if (audioStreams.length === 0) return []
  if (mode === 'all') return audioStreams.map((stream) => `0:${stream.index}`)
  if (typeof mode === 'number') {
    const selected = audioStreams.find((stream) => stream.index === mode)
    if (selected) return [`0:${selected.index}`]
  }
  const first = media.audio ?? audioStreams[0]
  return [`0:${first.index}`]
}

/** How many audio streams the selected output will contain. */
function audioTrackCount(media: MediaInfo | null, mode: AudioTracksMode): number {
  if (mode !== 'all' || !media) return 1
  return Math.max(1, media.streams.filter((stream) => stream.type === 'audio').length)
}

/** Seconds formatted compactly for FFmpeg arguments. */
function seconds(value: number): string {
  return String(Math.round(value * 1000) / 1000)
}

/** EBU R128 loudness filter; keep the source sample rate after loudnorm's 192 kHz path. */
function loudnessFilter(media: MediaInfo | null): string {
  const rate =
    media?.audio?.sampleRate && media.audio.sampleRate > 0 ? media.audio.sampleRate : 48000
  return `loudnorm=I=-16:TP=-1.5:LRA=11,aresample=${rate}`
}

/** How the encoder is driven: constant quality or an exact size budget. */
interface RateControl {
  mode: 'quality' | 'size'
  /** Video bitrate in kbit/s, only used in size mode. */
  videoKbps: number
  /** 0 = single pass, 1 = analysis pass, 2 = final pass. */
  pass: 0 | 1 | 2
  logFile: string
}

export interface PlanRequest {
  inputPath: string
  outputPath: string
  media: MediaInfo | null
  target: OutputTarget
  options: ConvertOptions
  engine: EngineInfo
}

export interface Plan {
  args: string[]
  /** Analysis pass that must run before `args` (two-pass size targeting). */
  prePassArgs?: string[]
  /** Which encoder/accel the plan ended up using (for the UI). */
  accel: AccelKind
  videoEncoder: string | null
  audioEncoder: string | null
  notes: string[]
}

/** Pick the best working hardware accelerator for a codec family. */
export function pickAccelerator(
  engine: EngineInfo,
  family: OutputTarget['family']
): { kind: AccelKind; encoder: string } | null {
  if (!family) return null
  const order: AccelKind[] = ['vaapi', 'nvenc', 'amf', 'qsv', 'videotoolbox']
  for (const kind of order) {
    const hit = engine.hardware.accelerators.find(
      (a) => a.family === family && a.kind === kind && a.works
    )
    if (hit) return { kind: hit.kind, encoder: hit.encoder }
  }
  return null
}

function videoArgs(
  encoder: string,
  accel: AccelKind,
  q: QualityLevel,
  quality: QualityPreset,
  container: string,
  family: OutputTarget['family'],
  rate: RateControl,
  bitDepth: number
): string[] {
  const args: string[] = ['-c:v', encoder]
  const pixelFormat = bitDepth > 8 ? 'yuv420p10le' : null
  const sizeMode = rate.mode === 'size'
  const twoPassEncoders = encoder === 'libx264' || encoder === 'libx265'
  const supportsSize = !['prores_ks', 'dnxhd', 'ffv1', 'gif', 'libwebp_anim', 'apng'].includes(
    encoder
  )
  const useBitrate = sizeMode && supportsSize
  const passArgs = (): string[] => {
    if (!useBitrate || !twoPassEncoders || rate.pass === 0) return []
    return ['-pass', String(rate.pass), '-passlogfile', rate.logFile]
  }

  switch (accel) {
    case 'vaapi':
      args.push('-qp', String(q.crf))
      break
    case 'nvenc':
      args.push('-preset', 'p5', '-rc', 'vbr', '-cq', String(q.crf), '-b:v', '0')
      if (family !== 'av1') args.push('-spatial-aq', '1')
      break
    case 'qsv':
      args.push('-global_quality', String(q.crf), '-preset', 'medium')
      break
    case 'amf':
      args.push(
        '-usage',
        'transcoding',
        '-quality',
        'balanced',
        '-rc',
        'cqp',
        '-qp_i',
        String(q.crf),
        '-qp_p',
        String(q.crf),
        '-qp_b',
        String(q.crf)
      )
      break
    case 'videotoolbox':
      args.push('-q:v', String(q.vtQuality))
      break
    default:
      break
  }

  if (useBitrate) {
    // Strip the quality flags added above: bitrate control replaces them.
    const qualityFlags = new Set([
      '-qp',
      '-cq',
      '-global_quality',
      '-q:v',
      '-qp_i',
      '-qp_p',
      '-qp_b',
      '-rc',
      '-spatial-aq',
      '-usage',
      '-quality',
      '-qscale'
    ])
    for (let index = args.length - 1; index >= 2; index--) {
      if (qualityFlags.has(args[index - 1])) args.splice(index - 1, 2)
    }
    const { maxrate, bufsize } = abrLimits(rate.videoKbps)
    // Peak caps keep an incompressible scene from blowing past the size limit.
    args.push('-b:v', `${rate.videoKbps}k`, '-maxrate', `${maxrate}k`, '-bufsize', `${bufsize}k`)
    if (encoder === 'libx264' || encoder === 'libx265') {
      args.push('-preset', q.preset, '-pix_fmt', pixelFormat ?? 'yuv420p')
    }
    if (encoder === 'libsvtav1')
      args.push('-preset', q.svtPreset, '-pix_fmt', pixelFormat ?? 'yuv420p')
    if (encoder === 'libvpx-vp9') {
      args.push('-row-mt', '1', '-deadline', 'good')
      if (pixelFormat) args.push('-pix_fmt', pixelFormat)
    }
    args.push(...passArgs())
  } else if (accel === 'cpu') {
    switch (encoder) {
      case 'libx264':
      case 'libx265':
        args.push(
          '-preset',
          q.preset,
          '-crf',
          String(q.crf),
          '-pix_fmt',
          pixelFormat ?? (quality === 'lossless' ? 'yuv444p' : 'yuv420p')
        )
        break
      case 'libsvtav1':
        args.push(
          '-preset',
          q.svtPreset,
          '-crf',
          String(q.crf),
          '-pix_fmt',
          pixelFormat ?? 'yuv420p'
        )
        break
      case 'libaom-av1':
        args.push('-crf', String(q.crf), '-b:v', '0', '-cpu-used', '6', '-row-mt', '1')
        break
      case 'libvpx-vp9':
        args.push('-crf', String(q.crf), '-b:v', '0', '-row-mt', '1', '-deadline', 'good')
        if (pixelFormat) args.push('-pix_fmt', pixelFormat)
        break
      case 'libvpx':
        args.push('-crf', String(q.crf), '-b:v', '2M', '-deadline', 'good')
        break
      case 'libxvid':
      case 'mpeg4':
      case 'mpeg2video':
      case 'wmv2':
        args.push('-q:v', String(q.qscale))
        break
      case 'prores_ks':
        args.push(
          '-profile:v',
          q.proresProfile,
          '-pix_fmt',
          q.proresProfile === '4' ? 'yuva444p10le' : 'yuv422p10le'
        )
        break
      case 'dnxhd':
        args.push('-profile:v', 'dnxhr_hq', '-pix_fmt', 'yuv422p')
        break
      case 'ffv1':
        args.push('-level', '3', '-g', '1', '-pix_fmt', 'yuv420p')
        break
      case 'libtheora':
        args.push('-q:v', String(Math.max(1, 11 - q.qscale)))
        break
      case 'gif':
      case 'libwebp_anim':
      case 'apng':
        // Animated image encoders take no quality flags; the filter chain drives them.
        break
      default:
        break
    }
  }

  if (HVC1_CONTAINERS.has(container) && (encoder === 'libx265' || encoder.includes('hevc'))) {
    args.push('-tag:v', 'hvc1')
  }
  return args
}

function audioArgs(encoder: string, q: QualityLevel): string[] {
  switch (encoder) {
    case 'aac':
      return ['-c:a', 'aac', '-b:a', `${q.audioKbps || 512}k`]
    case 'libfdk_aac':
      return ['-c:a', 'libfdk_aac', '-vbr', '5']
    case 'libmp3lame':
      return ['-c:a', 'libmp3lame', '-b:a', `${q.audioKbps || 320}k`]
    case 'libopus':
      return ['-c:a', 'libopus', '-b:a', `${q.audioKbps || 256}k`]
    case 'libvorbis':
      return [
        '-c:a',
        'libvorbis',
        '-q:a',
        q.audioKbps >= 256 ? '8' : q.audioKbps >= 192 ? '6' : '3'
      ]
    case 'flac':
      return ['-c:a', 'flac', '-compression_level', '8']
    case 'alac':
      return ['-c:a', 'alac']
    case 'ac3':
      return ['-c:a', 'ac3', '-b:a', '640k']
    case 'eac3':
      return ['-c:a', 'eac3', '-b:a', '640k']
    case 'mp2':
      return ['-c:a', 'mp2', '-b:a', '384k']
    case 'wmav2':
      return ['-c:a', 'wmav2', '-b:a', '192k']
    case 'libopencore_amrnb':
      return ['-c:a', 'libopencore_amrnb', '-b:a', '12.2k', '-ar', '8000', '-ac', '1']
    case 'pcm_s16le':
    case 'pcm_s24le':
    case 'pcm_s16be':
      return ['-c:a', encoder]
    default:
      return ['-c:a', encoder]
  }
}

/** Build the `-vf` filter chain for the requested scale/upload/animated-image case. */
export function buildFilters(
  target: OutputTarget,
  options: ConvertOptions,
  accel: AccelKind,
  alignEven = false,
  toneMap = false
): string[] {
  const height = resolutionHeight(options.resolution)
  const filters: string[] = [
    ...(toneMap ? [TONE_MAP_FILTER] : []),
    ...rotationFilters(options.rotate)
  ]

  if (target.family === 'gif') {
    const width = height ? Math.round((height * 16) / 9) : 480
    const chain = `fps=15,scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=256[p];[b][p]paletteuse=dither=bayer`
    return [filters.length > 0 ? `${filters.join(',')},${chain}` : chain]
  }

  // `trunc(.../2)*2` keeps both dimensions even: yuv420p based encoders (x264, x265,
  // VP9, MPEG, Xvid, WMV, Theora) refuse odd sizes, and sources with odd dimensions
  // are more common than they should be.
  // Vertical video for social presets: centre-crop to 9:16, then scale.
  if (options.aspect === 'vertical') {
    filters.push('crop=min(iw\\,ih*9/16):min(ih\\,iw*16/9)')
  }

  if (height !== null) filters.push(`scale=-2:trunc(min(ih\\,${height})/2)*2`)
  else if (alignEven || options.aspect === 'vertical') {
    if (options.aspect !== 'vertical') filters.push('scale=trunc(iw/2)*2:trunc(ih/2)*2')
  }

  if (accel === 'vaapi') filters.push('format=nv12', 'hwupload')
  else if (accel === 'qsv') filters.push('format=nv12', 'hwupload=extra_hw_frames=64')

  return filters
}

function globalAccelArgs(accel: AccelKind, engine: EngineInfo): string[] {
  switch (accel) {
    case 'vaapi': {
      const device = engine.hardware.vaapiDevice
      return device ? ['-vaapi_device', device] : []
    }
    case 'qsv':
      return ['-init_hw_device', 'qsv=hw', '-filter_hw_device', 'hw']
    default:
      return []
  }
}

export function buildPlan(req: PlanRequest): Plan {
  const { target, engine, media } = req
  const options = normalizeConvertOptions(req.options, target)
  const q = QUALITY_LEVELS[options.quality]
  // Remux ignores these preferences; keep them stored so toggling remux off restores them.
  const mappedAudioTracks: AudioTracksMode = options.remux ? 'first' : options.audioTracks
  const notes: string[] = []
  const trim = trimWindow(media?.durationSec ?? 0, options)

  if (trim.applied) {
    const end = trim.durationSec !== null ? trim.startSec + trim.durationSec : null
    notes.push(`trim: ${seconds(trim.startSec)}s${end !== null ? ` to ${seconds(end)}s` : ''}`)
  }
  if (!options.remux && options.rotate !== 0) {
    notes.push(`rotate: ${options.rotate} degrees clockwise`)
  }

  const head = [
    '-hide_banner',
    '-nostdin',
    '-loglevel',
    'error',
    '-progress',
    'pipe:1',
    '-nostats',
    '-y',
    ...(trim.applied && trim.startSec > 0 ? ['-ss', seconds(trim.startSec)] : []),
    '-i',
    req.inputPath,
    ...(trim.applied && trim.durationSec !== null ? ['-t', seconds(trim.durationSec)] : [])
  ]

  const videoColor = resolveVideoColor(media?.video, target, options.hdrMode)
  const colorActive =
    target.group === 'video' &&
    !options.remux &&
    (videoColor.sourceHdr || videoColor.sourceBitDepth > 8)
  const highBitDepth = colorActive && videoColor.outputBitDepth > 8
  const toneMap = colorActive && videoColor.toneMap
  const colorCpu = highBitDepth && options.hardware !== 'cpu' && !target.lossless
  const acceleratorsDisabled = options.hardware === 'cpu' || target.lossless || highBitDepth
  const picked = acceleratorsDisabled ? null : pickAccelerator(engine, target.family)
  const accel: AccelKind = picked ? picked.kind : 'cpu'
  const videoEncoder = target.videoEncoder ? (picked ? picked.encoder : target.videoEncoder) : null
  const audioEncoder = target.audioEncoder

  if (picked) notes.push(`hardware: ${picked.kind} (${picked.encoder})`)
  else if (!acceleratorsDisabled && target.family) notes.push('hardware: not available, using CPU')
  if (colorCpu) notes.push('color: 10-bit output uses the CPU encoder')
  if (toneMap) notes.push('color: HDR tone-mapped to SDR')
  else if (colorActive && videoColor.preserveHdr) notes.push('color: HDR kept at 10-bit')
  else if (highBitDepth) notes.push('color: 10-bit depth kept')
  else if (colorActive) notes.push('color: 10-bit source limited to 8-bit')

  const isAudioOnly = target.group === 'audio'
  const logFile = `${req.outputPath}.passlog`

  // --- size targeting -------------------------------------------------------
  const durationSec = effectiveDuration(media?.durationSec ?? 0, options)
  const sizeTargetMb = options.sizeTargetMb
  const sizeMode =
    sizeTargetMb != null &&
    sizeTargetMb > 0 &&
    !options.remux &&
    !isAudioOnly &&
    !target.lossless &&
    durationSec > 0

  // Keep each audio track small enough to leave room for video at tiny targets.
  const audioKbps = sizeMode ? Math.min(q.audioKbps || 192, 192) : q.audioKbps
  const sizedQuality: QualityLevel = { ...q, audioKbps }
  const audioBudgetKbps = audioKbps * audioTrackCount(media, mappedAudioTracks)

  let rate: RateControl = { mode: 'quality', videoKbps: 0, pass: 0, logFile }
  if (sizeMode && sizeTargetMb != null) {
    const videoKbps = targetVideoBitrateKbps({
      targetMb: sizeTargetMb,
      durationSec,
      audioKbps: audioBudgetKbps,
      compensation: SIZE_COMPENSATION
    })
    const twoPass = videoEncoder === 'libx264' || videoEncoder === 'libx265'
    rate = { mode: 'size', videoKbps, pass: twoPass ? 2 : 0, logFile }
    notes.push(
      `size target: ${sizeTargetMb} MB -> video ${videoKbps} kbit/s${twoPass ? ' (two-pass)' : ' (single pass)'}`
    )
    if (!twoPass) notes.push('size target: encoder does not support two-pass, using ABR')
  } else if (sizeTargetMb != null && sizeTargetMb > 0) {
    notes.push('size target ignored: needs a video stream, a duration and no remux')
  }

  // --- maps -----------------------------------------------------------------
  const keepCover = isAudioOnly && media?.coverArt != null && COVER_CONTAINERS.has(target.container)
  const audioMapsSelected = audioMaps(media, mappedAudioTracks)
  const subtitleKind =
    !trim.applied && !options.remux && options.subtitleTracks !== 'none'
      ? subtitleSupport(target)
      : 'none'
  const allSubtitleStreams = media?.streams.filter((stream) => stream.type === 'subtitle') ?? []
  const usableSubtitle = (stream: MediaInfo['streams'][number]): boolean =>
    subtitleKind === 'copy' || isTextSubtitleCodec(stream.codec)
  let subtitleStreams: MediaInfo['streams'] = []
  if (media && subtitleKind !== 'none' && !isAudioOnly) {
    if (options.subtitleTracks === 'all') {
      subtitleStreams = allSubtitleStreams.filter(usableSubtitle)
    } else if (typeof options.subtitleTracks === 'number') {
      const selected = allSubtitleStreams.find((stream) => stream.index === options.subtitleTracks)
      if (selected != null) {
        if (usableSubtitle(selected)) subtitleStreams = [selected]
        else {
          notes.push(
            'subtitles: the selected image-based track cannot be stored in this container and was dropped'
          )
        }
      } else {
        notes.push('subtitles: the selected track was not found and was dropped')
      }
    }
  }
  if (
    media &&
    subtitleKind === 'text' &&
    options.subtitleTracks === 'all' &&
    subtitleStreams.length < media.subtitleCount
  ) {
    notes.push('subtitles: image-based tracks cannot be stored in this container and were dropped')
  }
  const subtitleMapsSelected = subtitleStreams.map((stream) => `0:${stream.index}`)
  const maps = isAudioOnly
    ? [...audioMapsSelected, ...(keepCover && media?.coverArt ? [`0:${media.coverArt.index}`] : [])]
    : [videoMap(media), ...audioMapsSelected, ...subtitleMapsSelected]
  const mapArgs = maps.flatMap((value) => ['-map', value])
  const shouldNormalizeAudio =
    !options.remux &&
    options.normalizeAudio &&
    audioEncoder !== null &&
    audioMapsSelected.length > 0

  // --- sections -------------------------------------------------------------
  const videoSection: string[] = []
  const audioSection: string[] = []
  const subtitleSection: string[] = []
  const tail: string[] = []
  const bodyArgs: string[] = []
  const oddSized =
    media?.video != null &&
    ((media.video.width ?? 0) % 2 !== 0 || (media.video.height ?? 0) % 2 !== 0)
  const filters = buildFilters(
    target,
    options.remux ? { ...options, rotate: 0 } : options,
    accel,
    oddSized,
    toneMap
  )

  /** Video side of the command for one pass (2 = final pass). */
  const videoPart = (pass: 0 | 1 | 2): string[] => {
    const section: string[] = []
    if (isAudioOnly) {
      if (keepCover) section.push('-c:v', 'copy', '-disposition:v:0', 'attached_pic')
      else section.push('-vn')
      return section
    }
    section.push(...globalAccelArgs(accel, engine))
    if (videoEncoder && (!media || media.video)) {
      section.push(
        ...videoArgs(
          videoEncoder,
          accel,
          q,
          options.quality,
          target.container,
          target.family,
          { ...rate, pass },
          videoColor.outputBitDepth
        )
      )
    }
    if (filters.length > 0) section.push('-vf', filters.join(','))
    return section
  }

  if (options.remux) {
    bodyArgs.push(...mapArgs, '-c', 'copy')
    notes.push('remux: streams copied without re-encoding')
    if (isAudioOnly && !keepCover) videoSection.push('-vn')
  } else if (isAudioOnly) {
    bodyArgs.push(...mapArgs, '-sn', '-dn')
    videoSection.push(...videoPart(0))
    if (audioEncoder) {
      if (shouldNormalizeAudio) audioSection.push('-af', loudnessFilter(media))
      audioSection.push(...audioArgs(audioEncoder, sizedQuality))
    }
  } else {
    bodyArgs.push(...mapArgs, ...(subtitleMapsSelected.length === 0 ? ['-sn'] : []), '-dn')
    videoSection.push(...videoPart(rate.pass))
    if (audioEncoder && (!media || media.audio || audioMapsSelected.length > 0)) {
      if (shouldNormalizeAudio) audioSection.push('-af', loudnessFilter(media))
      audioSection.push(...audioArgs(audioEncoder, sizedQuality))
    } else if (!audioEncoder) {
      audioSection.push('-an')
    }
  }

  if (subtitleMapsSelected.length > 0) {
    const encoder = subtitleEncoder(target)
    if (encoder) subtitleSection.push('-c:s', encoder)
  }

  if (shouldNormalizeAudio) {
    notes.push('audio: loudness normalized to -16 LUFS, true peak -1.5 dBTP')
  }
  // Global metadata and chapters are copied by FFmpeg's defaults. A trimmed
  // timeline makes chapter timestamps misleading, so only then are they dropped.
  if (trim.applied) tail.push('-map_chapters', '-1')

  const colorSection: string[] = []
  if (colorActive) {
    const source = media?.video
    const tag = (value: string | undefined): string | null => {
      const cleaned = (value ?? '').trim()
      return cleaned && cleaned !== 'unknown' ? cleaned : null
    }
    if (toneMap) {
      colorSection.push(
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-colorspace',
        'bt709',
        '-color_range',
        'tv'
      )
    } else {
      const primaries = tag(source?.colorPrimaries)
      const transfer = tag(source?.colorTransfer)
      const space = tag(source?.colorSpace)
      const range = tag(source?.colorRange)
      if (primaries) colorSection.push('-color_primaries', primaries)
      if (transfer) colorSection.push('-color_trc', transfer)
      if (space) colorSection.push('-colorspace', space)
      if (range) colorSection.push('-color_range', range)
    }
  }

  if (FASTSTART_CONTAINERS.has(target.container)) tail.push('-movflags', '+faststart')
  if (target.family === 'gif') tail.push('-loop', '0')

  // Always state the container: extension inference picks image2 for ".png" (APNG
  // target) and can silently produce a frame sequence instead.
  const args = [
    ...head,
    ...bodyArgs,
    ...videoSection,
    ...colorSection,
    ...audioSection,
    ...subtitleSection,
    ...tail,
    '-f',
    target.container,
    req.outputPath
  ]

  const prePassArgs =
    rate.mode === 'size' && rate.pass === 2
      ? [...head, ...bodyArgs, ...videoPart(1), '-an', '-f', 'null', '-']
      : undefined

  return { args, prePassArgs, accel, videoEncoder, audioEncoder, notes }
}

export interface OutputPathRequest {
  inputPath: string
  template: string
  targetId: string
  extension: string
  outputDir: string | null
  collision: 'rename' | 'overwrite' | 'skip'
  exists: (candidate: string) => boolean
}

export interface OutputPathResult {
  path: string
  skip: boolean
}

/** Direction/format control characters that could spoof a file name in the UI. */
const BIDI_CONTROLS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g

/** UTF-8 length of a single code point, without depending on Buffer. */
function utf8Length(char: string): number {
  const code = char.codePointAt(0) ?? 0
  if (code <= 0x7f) return 1
  if (code <= 0x7ff) return 2
  if (code <= 0xffff) return 3
  return 4
}

/** Clamp a string to a UTF-8 byte budget (file systems limit names to 255 bytes). */
function clampBytes(value: string, maxBytes: number): string {
  let out = ''
  let bytes = 0
  for (const char of value) {
    const size = utf8Length(char)
    if (bytes + size > maxBytes) break
    out += char
    bytes += size
  }
  return out
}

/** Strip characters that must never end up in a generated file name. */
export function sanitizeSegment(value: string): string {
  const printable = Array.from(value)
    .map((char) => {
      const code = char.charCodeAt(0)
      // Control characters (newlines, tabs, NUL) become spaces so the words around
      // them do not get glued together.
      return code <= 31 || code === 127 ? ' ' : char
    })
    .join('')
  return clampBytes(
    printable
      .replace(BIDI_CONTROLS, '')
      .replace(/[/\\:*?"<>|]/g, '')
      .replace(/\.{2,}/g, '.')
      .replace(/\.+$/, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120),
    // Leaves room for the extension and a " (12)" suffix under the 255-byte limit.
    180
  )
}

export function applyTemplate(
  template: string,
  parts: { name: string; preset: string; date: string; ext: string }
): string {
  const raw = (template || '{name}')
    .replace(/\{name\}/g, parts.name)
    .replace(/\{preset\}/g, parts.preset)
    .replace(/\{date\}/g, parts.date)
    .replace(/\{ext\}/g, parts.ext)
  return sanitizeSegment(raw)
}

/**
 * Resolve the destination file, honouring the naming template and the collision
 * policy. Never returns the source path itself: overwriting the input is refused.
 */
export function resolveOutputPath(req: OutputPathRequest): OutputPathResult {
  const dir = req.outputDir && req.outputDir.trim() ? req.outputDir : path.dirname(req.inputPath)
  const fileName = path.basename(req.inputPath)
  const base = fileName.replace(/\.[^.]+$/, '')
  const date = new Date().toISOString().slice(0, 10)
  const safe =
    applyTemplate(req.template, {
      name: base,
      preset: req.targetId,
      date,
      ext: req.extension
    }) || base

  const build = (suffix: string): string => path.join(dir, `${safe}${suffix}.${req.extension}`)

  let candidate = build('')
  if (path.resolve(candidate) === path.resolve(req.inputPath)) candidate = build(' (1)')

  if (path.resolve(candidate) !== path.resolve(req.inputPath)) {
    if (!req.exists(candidate) || req.collision === 'overwrite') {
      return { path: candidate, skip: false }
    }
  }

  if (req.collision === 'skip') return { path: candidate, skip: true }

  let n = 1
  while (n < 10000) {
    const next = build(` (${n})`)
    if (path.resolve(next) !== path.resolve(req.inputPath) && !req.exists(next)) {
      return { path: next, skip: false }
    }
    n++
  }
  return { path: build(` (${Date.now()})`), skip: false }
}

function shellQuote(value: string): string {
  if (value.length > 0 && /^[A-Za-z0-9_@%+=:,./-]+$/.test(value)) return value
  return `'${value.replace(/'/g, `'\\''`)}'`
}

/** Human readable command line, for the "copy command" action and error reports. */
export function formatCommand(binary: string, args: string[]): string {
  return [binary, ...args].map(shellQuote).join(' ')
}
