import { describe, it, expect } from 'vitest'
import { abrLimits, estimateSizeBytes, targetVideoBitrateKbps } from '../src/main/ffmpeg/bitrate'
import {
  PRESETS,
  applyPreset,
  matchPreset,
  presetById,
  presetsForKind
} from '../src/shared/presets'
import { buildPlan } from '../src/main/ffmpeg/plan'
import { findTarget, resolveTargets, TARGET_SPECS } from '../src/main/ffmpeg/catalog'
import type {
  ConvertOptions,
  EngineInfo,
  MediaInfo,
  MediaStreamInfo,
  OutputTarget
} from '../src/shared/types'

function stream(type: 'video' | 'audio', codec: string): MediaStreamInfo {
  return {
    index: type === 'video' ? 0 : 1,
    type,
    codec,
    codecLong: '',
    profile: '',
    width: type === 'video' ? 1920 : null,
    height: type === 'video' ? 1080 : null,
    fps: type === 'video' ? 30 : null,
    pixelFormat: type === 'video' ? 'yuv420p' : '',
    sampleRate: type === 'audio' ? 48000 : null,
    channels: type === 'audio' ? 2 : null,
    channelLayout: type === 'audio' ? 'stereo' : '',
    bitRate: null,
    language: '',
    title: '',
    isDefault: true,
    attachedPic: false
  }
}

function media(overrides: Partial<MediaInfo> = {}): MediaInfo {
  const video = stream('video', 'h264')
  const audio = stream('audio', 'aac')
  return {
    path: '/in/movie.mkv',
    name: 'movie.mkv',
    sizeBytes: 1024,
    durationSec: 120,
    formatName: 'matroska',
    formatLongName: 'Matroska',
    bitRate: 0,
    streams: [video, audio],
    video,
    audio,
    coverArt: null,
    subtitleCount: 0,
    error: null,
    ...overrides
  }
}

function engine(overrides: Partial<EngineInfo> = {}): EngineInfo {
  return {
    available: true,
    source: 'bundled',
    ffmpegPath: '/opt/ffmpeg',
    ffprobePath: '/opt/ffprobe',
    version: 'n8.1',
    videoEncoders: TARGET_SPECS.map((t) => t.videoEncoder).filter((e): e is string => e !== null),
    audioEncoders: TARGET_SPECS.map((t) => t.audioEncoder).filter((e): e is string => e !== null),
    muxers: [...new Set(TARGET_SPECS.map((t) => t.container))],
    hardware: { vaapiDevice: null, hwaccels: [], accelerators: [], detectedAt: 0 },
    error: null,
    ...overrides
  }
}

const OPTIONS: ConvertOptions = {
  targetId: 'mp4-h264',
  quality: 'balanced',
  resolution: 'source',
  hardware: 'cpu',
  remux: false,
  sizeTargetMb: null,
  aspect: 'source',
  presetId: null,
  audioTracks: 'first',
  subtitleTracks: 'none',
  trimStartSec: null,
  trimEndSec: null,
  normalizeAudio: false,
  rotate: 0,
  hdrMode: 'auto'
}

function target(id: string, eng = engine()): OutputTarget {
  const found = findTarget(eng, id)
  if (!found) throw new Error(`missing target ${id}`)
  return found
}

function planFor(
  id: string,
  options: Partial<ConvertOptions> = {},
  mediaInfo: MediaInfo = media()
) {
  return buildPlan({
    inputPath: '/in/movie.mkv',
    outputPath: '/out/movie.mp4',
    media: mediaInfo,
    target: target(id),
    options: { ...OPTIONS, targetId: id, ...options },
    engine: engine()
  })
}

describe('targetVideoBitrateKbps', () => {
  it('splits the size budget between video and audio', () => {
    // 15 MB, 60 s, 128 kbit/s audio -> ~1965 kbit/s of video.
    const kbps = targetVideoBitrateKbps({ targetMb: 15, durationSec: 60, audioKbps: 128 })
    expect(kbps).toBeGreaterThan(1850)
    expect(kbps).toBeLessThan(1900)

    // The planner boosts the average a little: measured encodes land ~92% of the
    // requested size, so the boost closes the gap without ever exceeding it.
    const boosted = targetVideoBitrateKbps({
      targetMb: 15,
      durationSec: 60,
      audioKbps: 128,
      compensation: 1.1
    })
    expect(boosted).toBeGreaterThan(kbps)

    // The budget reserves a little for container overhead, so the estimate lands
    // just under the requested size: a size limit must never be exceeded.
    const mb = estimateSizeBytes(kbps, 128, 60) / 1024 / 1024
    expect(mb).toBeGreaterThan(14.2)
    expect(mb).toBeLessThanOrEqual(15)
  })

  it('gives a smaller bitrate for a longer file', () => {
    const short = targetVideoBitrateKbps({ targetMb: 10, durationSec: 60, audioKbps: 128 })
    const long = targetVideoBitrateKbps({ targetMb: 10, durationSec: 600, audioKbps: 128 })
    expect(long).toBeLessThan(short)
  })

  it('never returns a nonsense bitrate', () => {
    expect(targetVideoBitrateKbps({ targetMb: 0, durationSec: 60, audioKbps: 128 })).toBe(50)
    expect(targetVideoBitrateKbps({ targetMb: 10, durationSec: 0, audioKbps: 128 })).toBe(50)
    // A tiny target with a long duration floors at the minimum.
    expect(targetVideoBitrateKbps({ targetMb: 1, durationSec: 6000, audioKbps: 128 })).toBe(50)
  })

  it('keeps peak limits above the average', () => {
    const { maxrate, bufsize } = abrLimits(1000)
    expect(maxrate).toBeGreaterThan(1000)
    expect(bufsize).toBe(maxrate * 2)
  })
})

describe('presets', () => {
  it('are all wired to real targets', () => {
    for (const preset of PRESETS) {
      expect(findTarget(engine(), preset.targetId), preset.id).not.toBeNull()
    }
  })

  it('offers only video presets for a silent video and only audio ones for audio', () => {
    const targets = resolveTargets(engine())
    expect(
      presetsForKind(targets, 'video-only').every(
        (p) => p.targetId.startsWith('mp4') || p.targetId.startsWith('mkv')
      )
    ).toBe(true)
    expect(
      presetsForKind(targets, 'audio').every((p) => ['mp3', 'm4a-aac', 'flac'].includes(p.targetId))
    ).toBe(true)
    const audioIds = presetsForKind(targets, 'audio').map((p) => p.id)
    expect(audioIds).toContain('podcast')
    expect(audioIds).not.toContain('whatsapp')
  })

  it('applies every field of a preset', () => {
    const whatsapp = presetById('whatsapp')!
    const next = applyPreset(OPTIONS, whatsapp)
    expect(next.targetId).toBe('mp4-h264')
    expect(next.sizeTargetMb).toBe(15)
    expect(next.resolution).toBe('720')
    expect(next.presetId).toBe('whatsapp')
    expect(matchPreset(next)).toBe('whatsapp')
  })

  it('reports custom options as no preset', () => {
    expect(matchPreset({ ...OPTIONS, quality: 'small' })).toBeNull()
    expect(matchPreset(OPTIONS)).toBeNull()
  })
})

describe('plan with a size target', () => {
  it('uses a computed bitrate and two passes for x264', () => {
    const plan = planFor('mp4-h264', { sizeTargetMb: 15 })
    const args = plan.args.join(' ')
    expect(args).toContain('-b:v')
    expect(args).toContain('-pass 2')
    expect(args).toContain('-passlogfile /out/movie.mp4.passlog')
    expect(args).not.toContain('-crf')
    expect(plan.prePassArgs).toBeTruthy()
    const pre = plan.prePassArgs!.join(' ')
    expect(pre).toContain('-pass 1')
    expect(pre).toContain('-an')
    expect(pre.endsWith('-f null -')).toBe(true)
    expect(plan.notes.join(' ')).toContain('size target: 15 MB')
  })

  it('falls back to single-pass ABR for encoders without two-pass support', () => {
    const plan = planFor('webm-vp9', { sizeTargetMb: 15 })
    const args = plan.args.join(' ')
    expect(args).toContain('-b:v')
    expect(args).toContain('-maxrate')
    expect(plan.prePassArgs).toBeUndefined()
    expect(plan.notes.join(' ')).toContain('single pass')
  })

  it('caps the peaks so an incompressible scene cannot exceed the size', () => {
    const args = planFor('mp4-h264', { sizeTargetMb: 15 }).args.join(' ')
    expect(args).toContain('-maxrate')
    expect(args).toContain('-bufsize')
  })

  it('ignores the size target when remuxing or without a duration', () => {
    const remux = planFor('mp4-h264', { sizeTargetMb: 15, remux: true })
    expect(remux.args.join(' ')).toContain('-c copy')
    expect(remux.args.join(' ')).not.toContain('-b:v')

    const unknown = planFor('mp4-h264', { sizeTargetMb: 15 }, media({ durationSec: 0 }))
    expect(unknown.args.join(' ')).not.toContain('-b:v')
    expect(unknown.notes.join(' ')).toContain('size target ignored')
  })
})

describe('plan with vertical framing', () => {
  it('centre-crops to 9:16 before scaling', () => {
    const plan = planFor('mp4-h264', { aspect: 'vertical', resolution: '1080' })
    const args = plan.args.join(' ')
    expect(args).toContain('crop=min(iw\\,ih*9/16):min(ih\\,iw*16/9)')
    expect(args).toContain('scale=-2:trunc(min(ih\\,1080)/2)*2')
  })

  it('keeps the source framing by default', () => {
    const plan = planFor('mp4-h264')
    expect(plan.args.join(' ')).not.toContain('crop=')
  })
})
