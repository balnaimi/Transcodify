import { describe, it, expect } from 'vitest'
import { canRemux, findTarget, resolveTargets, TARGET_SPECS } from '../src/main/ffmpeg/catalog'
import type { EngineInfo, MediaInfo, MediaStreamInfo } from '../src/shared/types'

function stream(type: 'video' | 'audio', codec: string): MediaStreamInfo {
  return {
    index: 0,
    type,
    codec,
    codecLong: '',
    profile: '',
    width: null,
    height: null,
    fps: null,
    pixelFormat: '',
    sampleRate: null,
    channels: null,
    channelLayout: '',
    bitRate: null,
    language: '',
    title: '',
    isDefault: true,
    attachedPic: false
  }
}

function media(videoCodec: string | null, audioCodec: string | null): MediaInfo {
  const video = videoCodec ? stream('video', videoCodec) : null
  const audio = audioCodec ? stream('audio', audioCodec) : null
  return {
    path: '/in/a.mkv',
    name: 'a.mkv',
    sizeBytes: 1,
    durationSec: 10,
    formatName: 'matroska',
    formatLongName: '',
    bitRate: 0,
    streams: [video, audio].filter((s): s is MediaStreamInfo => s !== null),
    video,
    audio,
    coverArt: null,
    subtitleCount: 0,
    error: null
  }
}

function engine(video: string[], audio: string[], muxers: string[]): EngineInfo {
  return {
    available: true,
    source: 'bundled',
    ffmpegPath: '/ffmpeg',
    ffprobePath: '/ffprobe',
    version: 'test',
    videoEncoders: video,
    audioEncoders: audio,
    muxers,
    hardware: { vaapiDevice: null, hwaccels: [], accelerators: [], detectedAt: 0 },
    error: null
  }
}

const FULL_ENGINE = engine(
  TARGET_SPECS.map((t) => t.videoEncoder).filter((e): e is string => e !== null),
  TARGET_SPECS.map((t) => t.audioEncoder).filter((e): e is string => e !== null),
  [...new Set(TARGET_SPECS.map((t) => t.container))]
)

describe('resolveTargets', () => {
  it('marks every target available for a complete engine', () => {
    const targets = resolveTargets(FULL_ENGINE)
    expect(targets.length).toBe(TARGET_SPECS.length)
    expect(targets.every((t) => t.available)).toBe(true)
  })

  it('hides targets whose encoder or muxer is missing', () => {
    const limited = engine(['libx264'], ['aac'], ['mp4'])
    expect(findTarget(limited, 'mp4-h264')).not.toBeNull()
    expect(findTarget(limited, 'mp4-h265')).toBeNull()
    expect(findTarget(limited, 'webm-vp9')).toBeNull()
    expect(findTarget(limited, 'mkv-h264')).toBeNull()
  })

  it('never offers an unavailable target through findTarget', () => {
    const limited = engine(['libx264'], ['aac'], ['mp4'])
    expect(findTarget(limited, 'does-not-exist')).toBeNull()
  })
})

describe('canRemux', () => {
  it('allows a container swap when the codecs fit', () => {
    const target = findTarget(FULL_ENGINE, 'mp4-h264')
    expect(target).not.toBeNull()
    expect(canRemux(target!, media('h264', 'aac'))).toBe(true)
  })

  it('rejects codecs the container cannot carry', () => {
    const mp4 = findTarget(FULL_ENGINE, 'mp4-h264')!
    expect(canRemux(mp4, media('theora', 'vorbis'))).toBe(false)
    const webm = findTarget(FULL_ENGINE, 'webm-vp9')!
    expect(canRemux(webm, media('vp9', 'opus'))).toBe(true)
    expect(canRemux(webm, media('h264', 'aac'))).toBe(false)
  })

  it('always allows Matroska', () => {
    const mkv = findTarget(FULL_ENGINE, 'mkv-h264')!
    expect(canRemux(mkv, media('prores', 'pcm_s16le'))).toBe(true)
  })

  it('needs the matching stream to exist', () => {
    const audioTarget = findTarget(FULL_ENGINE, 'mp3')!
    expect(canRemux(audioTarget, media('h264', null))).toBe(false)
    expect(canRemux(audioTarget, media(null, 'mp3'))).toBe(true)
  })

  it('returns false without media info', () => {
    expect(canRemux(findTarget(FULL_ENGINE, 'mp4-h264')!, null)).toBe(false)
  })
})
