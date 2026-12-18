import { describe, it, expect } from 'vitest'
import {
  applyTemplate,
  buildFilters,
  buildPlan,
  formatCommand,
  pickAccelerator,
  QUALITY_LEVELS,
  resolveOutputPath,
  sanitizeSegment
} from '../src/main/ffmpeg/plan'
import { findTarget } from '../src/main/ffmpeg/catalog'
import type {
  ConvertOptions,
  EngineInfo,
  MediaInfo,
  MediaStreamInfo,
  OutputTarget
} from '../src/shared/types'

function stream(type: MediaStreamInfo['type'], codec: string): MediaStreamInfo {
  return {
    index: 0,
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
    videoEncoders: [
      'libx264',
      'libx265',
      'libsvtav1',
      'libvpx-vp9',
      'prores_ks',
      'ffv1',
      'mpeg2video',
      'wmv2',
      'libxvid',
      'libtheora',
      'gif',
      'libwebp_anim',
      'apng',
      'h264_vaapi'
    ],
    audioEncoders: [
      'aac',
      'libmp3lame',
      'libopus',
      'libvorbis',
      'flac',
      'pcm_s16le',
      'pcm_s24le',
      'pcm_s16be',
      'mp2',
      'wmav2',
      'alac'
    ],
    muxers: [
      'mp4',
      'matroska',
      'webm',
      'mov',
      'avi',
      'mpeg',
      'mpegts',
      'flv',
      'asf',
      'ogg',
      '3gp',
      'gif',
      'webp',
      'apng',
      'ipod',
      'mp3',
      'flac',
      'wav',
      'aiff',
      'opus',
      'ac3',
      'eac3',
      'mp2',
      'amr'
    ],
    hardware: {
      vaapiDevice: '/dev/dri/renderD128',
      hwaccels: ['vaapi'],
      accelerators: [],
      detectedAt: 0
    },
    error: null,
    ...overrides
  }
}

function options(overrides: Partial<ConvertOptions> = {}): ConvertOptions {
  return {
    targetId: 'mp4-h264',
    quality: 'balanced',
    resolution: 'source',
    hardware: 'cpu',
    remux: false,
    audioTracks: 'first',
    subtitleTracks: 'none',
    trimStartSec: null,
    trimEndSec: null,
    normalizeAudio: false,
    rotate: 0,
    hdrMode: 'auto',
    ...overrides
  }
}

function targetFor(eng: EngineInfo, id: string): OutputTarget {
  const target = findTarget(eng, id)
  if (!target) throw new Error(`missing target ${id}`)
  return target
}

function planFor(
  eng: EngineInfo,
  targetId: string,
  opts: Partial<ConvertOptions> = {},
  mediaInfo: MediaInfo | null = media()
) {
  return buildPlan({
    inputPath: '/in/movie.mkv',
    outputPath: '/out/movie.mp4',
    media: mediaInfo,
    target: targetFor(eng, targetId),
    options: options({ targetId, ...opts }),
    engine: eng
  })
}

describe('buildPlan', () => {
  it('builds an H.264/AAC MP4 with faststart', () => {
    const plan = planFor(engine(), 'mp4-h264')
    expect(plan.videoEncoder).toBe('libx264')
    expect(plan.accel).toBe('cpu')
    expect(plan.args).toContain('-progress')
    expect(plan.args.join(' ')).toContain('-c:v libx264')
    expect(plan.args.join(' ')).toContain('-crf 23')
    expect(plan.args.join(' ')).toContain('-c:a aac -b:a 192k')
    expect(plan.args.join(' ')).toContain('-movflags +faststart')
    expect(plan.args[plan.args.length - 1]).toBe('/out/movie.mp4')
  })

  it('adds the Apple HEVC tag inside MP4', () => {
    const args = planFor(engine(), 'mp4-h265').args.join(' ')
    expect(args).toContain('-c:v libx265')
    expect(args).toContain('-tag:v hvc1')
  })

  it('drops video for audio-only targets', () => {
    const plan = planFor(engine(), 'mp3')
    const args = plan.args.join(' ')
    expect(args).toContain('-vn')
    expect(args).toContain('-c:a libmp3lame')
    expect(args).not.toContain('-c:v')
  })

  it('copies streams for a remux', () => {
    const args = planFor(engine(), 'mp4-h264', { remux: true }).args.join(' ')
    expect(args).toContain('-c copy')
    expect(args).not.toContain('-crf')
  })

  it('scales without upscaling when a resolution is chosen', () => {
    const plan = planFor(engine(), 'mp4-h264', { resolution: '720' })
    expect(plan.args.join(' ')).toContain('scale=-2:trunc(min(ih\\,720)/2)*2')
  })

  it('aligns odd dimensions to even numbers', () => {
    const odd = media()
    odd.video = { ...odd.video!, width: 321, height: 241 }
    const plan = planFor(engine(), 'mp4-h264', {}, odd)
    expect(plan.args.join(' ')).toContain('scale=trunc(iw/2)*2:trunc(ih/2)*2')
  })

  it('does not add a scaler for even-sized sources at the source resolution', () => {
    const plan = planFor(engine(), 'mp4-h264')
    expect(plan.args.join(' ')).not.toContain('-vf')
  })

  it('states the container explicitly so the extension cannot pick a muxer', () => {
    const plan = planFor(engine(), 'apng')
    expect(plan.args.slice(-3)).toEqual(['-f', 'apng', '/out/movie.mp4'])
  })

  it('uses a working hardware encoder in auto mode', () => {
    const eng = engine({
      hardware: {
        vaapiDevice: '/dev/dri/renderD128',
        hwaccels: ['vaapi'],
        accelerators: [
          { kind: 'vaapi', encoder: 'h264_vaapi', family: 'h264', works: true, detail: 'ok' }
        ],
        detectedAt: 1
      }
    })
    const plan = planFor(eng, 'mp4-h264', { hardware: 'auto' })
    expect(plan.accel).toBe('vaapi')
    expect(plan.videoEncoder).toBe('h264_vaapi')
    expect(plan.args.join(' ')).toContain('-vaapi_device /dev/dri/renderD128')
    expect(plan.args.join(' ')).toContain('-vf format=nv12,hwupload')
    expect(plan.args.join(' ')).toContain('-qp 23')
  })

  it('keeps software encoding when hardware mode is cpu', () => {
    const eng = engine({
      hardware: {
        vaapiDevice: '/dev/dri/renderD128',
        hwaccels: ['vaapi'],
        accelerators: [
          { kind: 'vaapi', encoder: 'h264_vaapi', family: 'h264', works: true, detail: 'ok' }
        ],
        detectedAt: 1
      }
    })
    const plan = planFor(eng, 'mp4-h264', { hardware: 'cpu' })
    expect(plan.videoEncoder).toBe('libx264')
    expect(plan.args.join(' ')).not.toContain('vaapi')
  })

  it('builds an animated GIF with a palette filter and no audio', () => {
    const plan = planFor(engine(), 'gif')
    const args = plan.args.join(' ')
    expect(args).toContain('palettegen')
    expect(args).toContain('-an')
    expect(args).toContain('-loop 0')
  })

  it('uses lossless settings', () => {
    const plan = planFor(engine(), 'mkv-ffv1')
    expect(plan.args.join(' ')).toContain('-c:v ffv1')
    const x264 = planFor(engine(), 'mp4-h264', { quality: 'lossless' }).args.join(' ')
    expect(x264).toContain('-crf 0')
    expect(x264).toContain('-pix_fmt yuv444p')
    expect(QUALITY_LEVELS.lossless.crf).toBe(0)
  })
})

describe('stream mapping and cover art', () => {
  function coverMedia(): MediaInfo {
    const audio = { ...stream('audio', 'aac'), index: 0 }
    const cover = {
      ...stream('video', 'png'),
      index: 1,
      attachedPic: true,
      width: 320,
      height: 320
    }
    const info = media({ streams: [audio, cover], video: null, audio, coverArt: cover })
    return info
  }

  it('maps by explicit stream index instead of 0:v:0', () => {
    const video = { ...stream('video', 'h264'), index: 1 }
    const audio = { ...stream('audio', 'aac'), index: 0 }
    const cover = { ...stream('video', 'mjpeg'), index: 2, attachedPic: true }
    const info = media({ streams: [audio, video, cover], video, audio, coverArt: cover })
    const plan = planFor(engine(), 'mp4-h264', {}, info)
    const args = plan.args.join(' ')
    expect(args).toContain('-map 0:1')
    expect(args).toContain('-map 0:0')
    expect(args).not.toContain('0:v:0?')
  })

  it('encodes cover-art audio as audio only and keeps the cover', () => {
    const plan = planFor(engine(), 'mp3', {}, coverMedia())
    const args = plan.args.join(' ')
    expect(args).toContain('-map 0:0')
    expect(args).toContain('-map 0:1')
    expect(args).toContain('-c:v copy -disposition:v:0 attached_pic')
    expect(args).toContain('-c:a libmp3lame')
    expect(args).not.toContain('-vn')
    expect(args).not.toContain('libx264')
    expect(args).not.toContain('-vf')
  })

  it('drops the cover for containers that cannot carry one', () => {
    const plan = planFor(engine(), 'opus', {}, coverMedia())
    const args = plan.args.join(' ')
    expect(args).toContain('-vn')
    expect(args).not.toContain('attached_pic')
    expect(args).not.toContain('-map 0:1')
  })
})

describe('tracks, subtitles and timing', () => {
  function multiAudioMedia(): MediaInfo {
    const video = { ...stream('video', 'h264'), index: 0 }
    const firstAudio = { ...stream('audio', 'aac'), index: 1 }
    const secondAudio = { ...stream('audio', 'aac'), index: 2 }
    return media({
      streams: [video, firstAudio, secondAudio],
      video,
      audio: firstAudio
    })
  }

  function subtitleMedia(): MediaInfo {
    const video = { ...stream('video', 'h264'), index: 0 }
    const audio = { ...stream('audio', 'aac'), index: 1 }
    const textSubtitle = { ...stream('subtitle', 'subrip'), index: 2 }
    const imageSubtitle = { ...stream('subtitle', 'hdmv_pgs_subtitle'), index: 3 }
    return media({
      streams: [video, audio, textSubtitle, imageSubtitle],
      video,
      audio,
      subtitleCount: 2
    })
  }

  it('maps all audio streams only when explicitly requested and supported', () => {
    const all = planFor(engine(), 'mp4-h264', { audioTracks: 'all' }, multiAudioMedia())
    expect(all.args.join(' ')).toContain('-map 0:1')
    expect(all.args.join(' ')).toContain('-map 0:2')

    const first = planFor(engine(), 'mp4-h264', {}, multiAudioMedia())
    expect(first.args.join(' ')).toContain('-map 0:1')
    expect(first.args.join(' ')).not.toContain('-map 0:2')

    const avi = planFor(engine(), 'avi-mpeg4', { audioTracks: 'all' }, multiAudioMedia())
    expect(avi.args.join(' ')).toContain('-map 0:1')
    expect(avi.args.join(' ')).not.toContain('-map 0:2')
  })

  it('converts or copies text subtitles without dropping supported tracks', () => {
    const mp4 = planFor(engine(), 'mp4-h264', { subtitleTracks: 'all' }, subtitleMedia()).args.join(
      ' '
    )
    expect(mp4).toContain('-map 0:2')
    expect(mp4).not.toContain('-map 0:3')
    expect(mp4).toContain('-c:s mov_text')
    expect(mp4).not.toContain('-sn')

    const mkv = planFor(engine(), 'mkv-h264', { subtitleTracks: 'all' }, subtitleMedia()).args.join(
      ' '
    )
    expect(mkv).toContain('-map 0:2')
    expect(mkv).toContain('-map 0:3')
    expect(mkv).toContain('-c:s copy')

    const webm = planFor(
      engine(),
      'webm-vp9',
      { subtitleTracks: 'all' },
      subtitleMedia()
    ).args.join(' ')
    expect(webm).toContain('-map 0:2')
    expect(webm).not.toContain('-map 0:3')
    expect(webm).toContain('-c:s webvtt')

    const avi = planFor(
      engine(),
      'avi-mpeg4',
      { subtitleTracks: 'all' },
      subtitleMedia()
    ).args.join(' ')
    expect(avi).not.toContain('-map 0:2')
    expect(avi).not.toContain('-c:s')
    expect(avi).toContain('-sn')

    const dropped = planFor(engine(), 'mp4-h264', {}, subtitleMedia()).args.join(' ')
    expect(dropped).not.toContain('-map 0:2')
    expect(dropped).toContain('-sn')
  })

  it('keeps the subtitle preference but skips subtitle mapping while trimming', () => {
    const trimmed = planFor(
      engine(),
      'mp4-h264',
      { subtitleTracks: 'all', trimStartSec: 1 },
      subtitleMedia()
    ).args.join(' ')
    expect(trimmed).toContain('-sn')
    expect(trimmed).not.toContain('-map 0:2')
    expect(trimmed).not.toContain('-c:s')
  })

  it('maps a selected audio track and falls back to the first when it is missing', () => {
    const info = multiAudioMedia()
    const second = planFor(engine(), 'mp4-h264', { audioTracks: 2 }, info).args.join(' ')
    expect(second).toContain('-map 0:2')
    expect(second).not.toContain('-map 0:1')

    const audioOnly = planFor(engine(), 'mp3', { audioTracks: 2 }, info).args.join(' ')
    expect(audioOnly).toContain('-map 0:2')
    expect(audioOnly).not.toContain('-map 0:1')

    const missing = planFor(engine(), 'mp4-h264', { audioTracks: 99 }, info).args.join(' ')
    expect(missing).toContain('-map 0:1')
    expect(missing).not.toContain('-map 0:99')

    const remux = planFor(engine(), 'mp4-h264', { audioTracks: 2, remux: true }, info).args.join(
      ' '
    )
    expect(remux).toContain('-map 0:1')
    expect(remux).not.toContain('-map 0:2')
  })

  it('maps one selected subtitle track and reports unsupported selections', () => {
    const info = subtitleMedia()
    const text = planFor(engine(), 'mp4-h264', { subtitleTracks: 2 }, info).args.join(' ')
    expect(text).toContain('-map 0:2')
    expect(text).not.toContain('-map 0:3')
    expect(text).toContain('-c:s mov_text')

    const image = planFor(engine(), 'mp4-h264', { subtitleTracks: 3 }, info).args.join(' ')
    expect(image).not.toContain('-map 0:3')
    expect(image).not.toContain('-c:s')
    expect(image).toContain('-sn')

    const copied = planFor(engine(), 'mkv-h264', { subtitleTracks: 3 }, info).args.join(' ')
    expect(copied).toContain('-map 0:3')
    expect(copied).toContain('-c:s copy')

    const missing = planFor(engine(), 'mp4-h264', { subtitleTracks: 99 }, info)
    expect(missing.args.join(' ')).not.toContain('-map 0:99')
    expect(missing.notes.join(' ')).toContain('selected track was not found')
  })

  it('does not carry subtitle tracks through a remux', () => {
    const remux = planFor(
      engine(),
      'mkv-h264',
      { remux: true, subtitleTracks: 'all', audioTracks: 'all' },
      subtitleMedia()
    ).args.join(' ')
    expect(remux).toContain('-c copy')
    expect(remux).toContain('-map 0:1')
    expect(remux).not.toContain('-map 0:2')
  })

  it('seeks to the trim range and keeps metadata while dropping chapters', () => {
    const trimmed = planFor(engine(), 'mp4-h264', { trimStartSec: 2, trimEndSec: 5 }).args.join(' ')
    expect(trimmed).toContain('-ss 2 -i /in/movie.mkv -t 3')
    expect(trimmed).toContain('-map_chapters -1')

    const full = planFor(engine(), 'mp4-h264').args.join(' ')
    expect(full).not.toContain('-ss 2')
    expect(full).not.toContain('-t 3')
    expect(full).not.toContain('-map_chapters -1')
  })

  it('normalizes loudness only when re-encoding and audio is present', () => {
    const normalized = planFor(engine(), 'mp4-h264', { normalizeAudio: true }).args.join(' ')
    expect(normalized).toContain('-af loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000')
    expect(normalized).toContain('-c:a aac')

    const remux = planFor(engine(), 'mp4-h264', {
      normalizeAudio: true,
      remux: true
    }).args.join(' ')
    expect(remux).not.toContain('loudnorm')

    const noAudio = media()
    noAudio.video = { ...noAudio.video!, index: 0 }
    noAudio.audio = null
    noAudio.streams = [noAudio.video]
    const silent = planFor(engine(), 'mp4-h264', { normalizeAudio: true }, noAudio).args.join(' ')
    expect(silent).not.toContain('loudnorm')
  })
})

describe('rotation filters', () => {
  it('prefixes rotation before crop and scale', () => {
    const eng = engine()
    const target = targetFor(eng, 'mp4-h264')
    expect(buildFilters(target, options({ rotate: 90 }), 'cpu')).toEqual(['transpose=clock'])
    expect(buildFilters(target, options({ rotate: 180 }), 'cpu')).toEqual([
      'transpose=clock',
      'transpose=clock'
    ])
    expect(buildFilters(target, options({ rotate: 270 }), 'cpu')).toEqual(['transpose=cclock'])
    expect(buildFilters(target, options({ rotate: 90, resolution: '720' }), 'cpu')[0]).toBe(
      'transpose=clock'
    )
  })

  it('applies rotation only for re-encoded video outputs', () => {
    const rotated = planFor(engine(), 'mp4-h264', { rotate: 90 }).args.join(' ')
    expect(rotated).toContain('-vf transpose=clock')
    const remux = planFor(engine(), 'mp4-h264', { rotate: 90, remux: true }).args.join(' ')
    expect(remux).not.toContain('transpose')
  })
})

describe('HDR and 10-bit color', () => {
  function coloredMedia(videoColor: Partial<MediaStreamInfo> = {}): MediaInfo {
    const base = media()
    const video = {
      ...base.video!,
      pixelFormat: 'yuv420p10le',
      bitDepth: 10,
      colorRange: 'tv',
      colorSpace: 'bt2020nc',
      colorTransfer: 'smpte2084',
      colorPrimaries: 'bt2020',
      ...videoColor
    }
    base.video = video
    base.streams = [video, ...base.streams.filter((stream) => stream.type !== 'video')]
    return base
  }

  function sdrTenBitMedia(): MediaInfo {
    return coloredMedia({
      pixelFormat: 'yuv420p10le',
      bitDepth: 10,
      colorSpace: 'bt709',
      colorTransfer: 'bt709',
      colorPrimaries: 'bt709'
    })
  }

  function hardwareEngine(): EngineInfo {
    return engine({
      hardware: {
        vaapiDevice: null,
        hwaccels: ['nvenc'],
        accelerators: [
          {
            kind: 'nvenc',
            encoder: 'hevc_nvenc',
            family: 'hevc',
            works: true,
            detail: 'ok'
          }
        ],
        detectedAt: 1
      }
    })
  }

  it('keeps HDR10 at 10-bit for HEVC/AV1/VP9 and bypasses hardware', () => {
    const hdr = coloredMedia()
    const hevc = planFor(hardwareEngine(), 'mp4-h265', { hardware: 'auto' }, hdr)
    expect(hevc.accel).toBe('cpu')
    expect(hevc.videoEncoder).toBe('libx265')
    const hevcText = hevc.args.join(' ')
    expect(hevcText).toContain('-pix_fmt yuv420p10le')
    expect(hevcText).toContain('-color_primaries bt2020')
    expect(hevcText).toContain('-color_trc smpte2084')
    expect(hevcText).toContain('-colorspace bt2020nc')
    expect(hevcText).not.toContain('zscale')
    expect(hevcText).not.toContain('tonemap')
    expect(hevc.notes.join(' ')).toContain('HDR kept at 10-bit')

    expect(planFor(engine(), 'mp4-av1', {}, hdr).args.join(' ')).toContain('-pix_fmt yuv420p10le')
    expect(planFor(engine(), 'webm-vp9', {}, hdr).args.join(' ')).toContain('-pix_fmt yuv420p10le')
  })

  it('tone-maps HDR when the target cannot keep it or SDR is requested', () => {
    const hdr = coloredMedia()
    const h264 = planFor(engine(), 'mp4-h264', {}, hdr)
    const h264Text = h264.args.join(' ')
    expect(h264Text).toContain('zscale=t=linear:npl=100')
    expect(h264Text).toContain('tonemap=tonemap=hable:desat=0')
    expect(h264Text).not.toContain('yuv420p10le')
    expect(h264Text).toContain('-color_primaries bt709')
    expect(h264Text).toContain('-color_trc bt709')
    expect(h264.notes.join(' ')).toContain('tone-mapped to SDR')

    const forced = planFor(engine(), 'mp4-h265', { hdrMode: 'sdr' }, hdr).args.join(' ')
    expect(forced).toContain('zscale=t=linear:npl=100')
    expect(forced).not.toContain('yuv420p10le')
    expect(forced).toContain('-color_trc bt709')
  })

  it('preserves 10-bit SDR color and leaves 8-bit SDR alone', () => {
    const tenBit = planFor(engine(), 'mp4-h265', {}, sdrTenBitMedia()).args.join(' ')
    expect(tenBit).toContain('-pix_fmt yuv420p10le')
    expect(tenBit).not.toContain('zscale')
    expect(tenBit).toContain('-color_primaries bt709')

    const down = planFor(engine(), 'mp4-h264', {}, sdrTenBitMedia()).args.join(' ')
    expect(down).not.toContain('yuv420p10le')
    expect(down).not.toContain('zscale')

    const eight = planFor(engine(), 'mp4-h265', {}, media()).args.join(' ')
    expect(eight).not.toContain('yuv420p10le')
    expect(eight).not.toContain('zscale')
    expect(eight).not.toContain('-color_primaries')
  })

  it('does not tone-map audio-only or remux outputs', () => {
    const hdr = coloredMedia()
    const audio = planFor(engine(), 'mp3', {}, hdr).args.join(' ')
    expect(audio).not.toContain('zscale')
    expect(audio).not.toContain('-color_primaries')
    expect(audio).not.toContain('yuv420p10le')

    const remux = planFor(engine(), 'mkv-h265', { remux: true }, hdr).args.join(' ')
    expect(remux).toContain('-c copy')
    expect(remux).not.toContain('zscale')
    expect(remux).not.toContain('-color_primaries')
    expect(remux).not.toContain('yuv420p10le')
  })

  it('places HDR tone mapping before rotation in the filter chain', () => {
    const target = targetFor(engine(), 'mp4-h264')
    const filters = buildFilters(target, options({ rotate: 90 }), 'cpu', false, true)
    expect(filters[0]).toContain('zscale=t=linear:npl=100')
    expect(filters[1]).toBe('transpose=clock')
  })
})

describe('pickAccelerator', () => {
  it('ignores accelerators that failed their test encode', () => {
    const eng = engine({
      hardware: {
        vaapiDevice: '/dev/dri/renderD128',
        hwaccels: ['vaapi'],
        accelerators: [
          { kind: 'vaapi', encoder: 'h264_vaapi', family: 'h264', works: false, detail: 'boom' }
        ],
        detectedAt: 1
      }
    })
    expect(pickAccelerator(eng, 'h264')).toBeNull()
  })
})

describe('buildFilters', () => {
  it('returns no filters for the source resolution and CPU', () => {
    const eng = engine()
    expect(buildFilters(targetFor(eng, 'mp4-h264'), options(), 'cpu')).toEqual([])
  })
})

describe('resolveOutputPath', () => {
  const base = {
    inputPath: '/in/movie.mkv',
    template: '{name}',
    targetId: 'mp4-h264',
    extension: 'mp4',
    outputDir: null,
    collision: 'rename' as const,
    exists: () => false
  }

  it('writes next to the source by default', () => {
    expect(resolveOutputPath(base).path).toBe('/in/movie.mp4')
  })

  it('applies the naming template tokens', () => {
    const result = resolveOutputPath({ ...base, template: '{name}_{preset}_{date}' })
    expect(result.path).toMatch(/^\/in\/movie_mp4-h264_\d{4}-\d{2}-\d{2}\.mp4$/)
  })

  it('honours a custom output folder', () => {
    expect(resolveOutputPath({ ...base, outputDir: '/out' }).path).toBe('/out/movie.mp4')
  })

  it('never overwrites the source file', () => {
    const result = resolveOutputPath({
      ...base,
      template: '{name}',
      extension: 'mkv',
      collision: 'overwrite',
      exists: () => false
    })
    expect(result.path).toBe('/in/movie (1).mkv')
  })

  it('renames on collision', () => {
    const taken = new Set(['/in/movie.mp4', '/in/movie (1).mp4'])
    const result = resolveOutputPath({ ...base, exists: (p) => taken.has(p) })
    expect(result.path).toBe('/in/movie (2).mp4')
    expect(result.skip).toBe(false)
  })

  it('skips when asked to', () => {
    const result = resolveOutputPath({
      ...base,
      collision: 'skip',
      exists: (p) => p === '/in/movie.mp4'
    })
    expect(result.skip).toBe(true)
  })

  it('overwrites when asked to', () => {
    const result = resolveOutputPath({
      ...base,
      collision: 'overwrite',
      exists: () => true
    })
    expect(result.path).toBe('/in/movie.mp4')
    expect(result.skip).toBe(false)
  })
})

describe('naming helpers', () => {
  it('strips path separators from generated names', () => {
    expect(sanitizeSegment('../../etc/passwd')).toBe('.etcpasswd')
    expect(
      applyTemplate('{name}/{preset}', {
        name: 'a',
        preset: 'b',
        date: 'x',
        ext: 'y'
      })
    ).toBe('ab')
  })
})

describe('formatCommand', () => {
  it('quotes only what needs quoting', () => {
    expect(formatCommand('/opt/ffmpeg', ['-i', '/in/my file.mkv', '-c:v', 'libx264'])).toBe(
      "/opt/ffmpeg -i '/in/my file.mkv' -c:v libx264"
    )
  })
})
