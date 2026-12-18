import { describe, it, expect } from 'vitest'
import {
  computePercent,
  estimateEta,
  parseEncoders,
  parseHwaccels,
  parseMuxers,
  parseProgressChunk,
  parseRational,
  parseVersion,
  pickErrorMessage,
  toMediaInfo
} from '../src/main/ffmpeg/parse'

const ENCODERS_OUTPUT = `Encoders:
 V..... = Video
 A..... = Audio
 S..... = Subtitle
 .F.... = Frame-level multithreading
 ------
 V....D libx264              libx264 H.264 / AVC (codec h264)
 V....D libsvtav1            SVT-AV1 encoder (codec av1)
 A....D aac                  AAC (Advanced Audio Coding)
 A....D libmp3lame           libmp3lame MP3 (MPEG audio layer 3)
 S..... srt                  SubRip subtitle
`

const FORMATS_OUTPUT = `File formats:
 D. = Demuxing supported
 .E = Muxing supported
 --
 D  3dostr          3dostr
  E 3g2             3GPP2
 DE matroska        Matroska
 DE mp4              QuickTime / MOV
 D  mp3              MP3
  E webm             WebM
`

const PROBE_JSON = JSON.stringify({
  streams: [
    {
      index: 0,
      codec_type: 'video',
      codec_name: 'h264',
      codec_long_name: 'H.264 / AVC',
      profile: 'High',
      width: 1920,
      height: 1080,
      avg_frame_rate: '30000/1001',
      pix_fmt: 'yuv420p',
      color_range: 'tv',
      color_space: 'bt709',
      color_transfer: 'bt709',
      color_primaries: 'bt709',
      disposition: { default: 1 }
    },
    {
      index: 1,
      codec_type: 'audio',
      codec_name: 'aac',
      sample_rate: '48000',
      channels: 2,
      channel_layout: 'stereo',
      bit_rate: '128000',
      tags: { language: 'ara', title: 'Arabic' },
      disposition: { default: 1 }
    },
    { index: 2, codec_type: 'subtitle', codec_name: 'subrip' }
  ],
  format: {
    format_name: 'matroska,webm',
    format_long_name: 'Matroska / WebM',
    duration: '125.400000',
    bit_rate: '1500000'
  }
})

// A YouTube-style audio download: audio track plus cover art that ffprobe reports as
// a video stream with the `attached_pic` disposition.
const COVER_PROBE_JSON = JSON.stringify({
  streams: [
    { index: 0, codec_type: 'audio', codec_name: 'aac', disposition: { default: 1 } },
    {
      index: 1,
      codec_type: 'video',
      codec_name: 'png',
      width: 320,
      height: 320,
      disposition: { attached_pic: 1 }
    }
  ],
  format: { format_name: 'mov,mp4,m4a', duration: '20.000000' }
})

describe('parseEncoders', () => {
  it('collects encoder names per media type and skips the legend', () => {
    const lists = parseEncoders(ENCODERS_OUTPUT)
    expect(lists.video).toEqual(['libx264', 'libsvtav1'])
    expect(lists.audio).toEqual(['aac', 'libmp3lame'])
    expect(lists.subtitle).toEqual(['srt'])
  })
})

describe('parseMuxers', () => {
  it('returns only muxing-capable formats without legend noise', () => {
    expect(parseMuxers(FORMATS_OUTPUT)).toEqual(['3g2', 'matroska', 'mp4', 'webm'])
  })
})

describe('parseHwaccels', () => {
  it('reads the accelerator list', () => {
    expect(parseHwaccels('Hardware acceleration methods:\nvaapi\ncuda\n')).toEqual([
      'vaapi',
      'cuda'
    ])
  })
})

describe('parseVersion', () => {
  it('extracts the version token', () => {
    expect(parseVersion('ffmpeg version n8.1.3-20260924 Copyright (c) 2000-2026')).toBe(
      'n8.1.3-20260924'
    )
    expect(parseVersion('')).toBe('')
  })
})

describe('parseProgressChunk', () => {
  it('maps -progress keys to a tick', () => {
    const tick = parseProgressChunk(
      [
        'frame=120',
        'fps=42.5',
        'out_time_us=4000000',
        'total_size=1048576',
        'speed=1.25x',
        'progress=continue'
      ].join('\n')
    )
    expect(tick.frame).toBe(120)
    expect(tick.fps).toBe(42.5)
    expect(tick.outTimeSec).toBe(4)
    expect(tick.totalSizeBytes).toBe(1048576)
    expect(tick.speed).toBe(1.25)
    expect(tick.done).toBe(false)
  })

  it('treats N/A speed as unknown and marks the end', () => {
    const tick = parseProgressChunk('speed=N/A\nprogress=end\n')
    expect(tick.speed).toBeNull()
    expect(tick.done).toBe(true)
  })
})

describe('parseRational', () => {
  it('parses ffmpeg rationals', () => {
    expect(parseRational('30000/1001')).toBeCloseTo(29.97, 2)
    expect(parseRational('25/1')).toBe(25)
    expect(parseRational('0/0')).toBeNull()
    expect(parseRational(undefined)).toBeNull()
  })
})

describe('toMediaInfo', () => {
  it('normalizes streams and format metadata', () => {
    const info = toMediaInfo(PROBE_JSON, '/media/movie.mkv', 12345)
    expect(info.name).toBe('movie.mkv')
    expect(info.sizeBytes).toBe(12345)
    expect(info.durationSec).toBeCloseTo(125.4, 1)
    expect(info.formatName).toBe('matroska,webm')
    expect(info.video?.codec).toBe('h264')
    expect(info.video?.fps).toBeCloseTo(29.97, 1)
    expect(info.video?.bitDepth).toBe(8)
    expect(info.video?.colorTransfer).toBe('bt709')
    expect(info.video?.colorPrimaries).toBe('bt709')
    expect(info.audio?.language).toBe('ara')
    expect(info.audio?.bitRate).toBe(128000)
    expect(info.subtitleCount).toBe(1)
  })

  it('reads 10-bit/HDR color metadata and derives depth from the pixel format', () => {
    const hdr = JSON.parse(PROBE_JSON) as { streams: Array<Record<string, unknown>> }
    Object.assign(hdr.streams[0], {
      pix_fmt: 'yuv420p10le',
      color_range: 'tv',
      color_space: 'bt2020nc',
      color_transfer: 'smpte2084',
      color_primaries: 'bt2020'
    })
    const info = toMediaInfo(JSON.stringify(hdr), '/media/hdr.mkv', 1)
    expect(info.video?.bitDepth).toBe(10)
    expect(info.video?.pixelFormat).toBe('yuv420p10le')
    expect(info.video?.colorRange).toBe('tv')
    expect(info.video?.colorSpace).toBe('bt2020nc')
    expect(info.video?.colorTransfer).toBe('smpte2084')
    expect(info.video?.colorPrimaries).toBe('bt2020')
  })

  it('throws on unusable payloads', () => {
    expect(() => toMediaInfo('not json', '/x.mp4', 1)).toThrow()
  })

  it('treats attached cover art as art, not as a video track', () => {
    const info = toMediaInfo(COVER_PROBE_JSON, '/media/song.m4a', 100)
    expect(info.video).toBeNull()
    expect(info.audio?.codec).toBe('aac')
    expect(info.coverArt?.codec).toBe('png')
    expect(info.coverArt?.attachedPic).toBe(true)
    expect(info.streams).toHaveLength(2)
  })

  it('keeps a real video stream and reports cover art separately', () => {
    const withCover = JSON.parse(PROBE_JSON) as { streams: unknown[] }
    withCover.streams.push({
      index: 9,
      codec_type: 'video',
      codec_name: 'mjpeg',
      disposition: { attached_pic: 1 }
    })
    const info = toMediaInfo(JSON.stringify(withCover), '/media/movie.mkv', 1)
    expect(info.video?.codec).toBe('h264')
    expect(info.coverArt?.codec).toBe('mjpeg')
  })
})

describe('progress math', () => {
  it('clamps percentages', () => {
    expect(computePercent(100, 50)).toBe(50)
    expect(computePercent(100, 200)).toBe(100)
    expect(computePercent(0, 10)).toBe(0)
  })

  it('estimates the remaining time', () => {
    expect(estimateEta(100, 50, 2)).toBe(25)
    expect(estimateEta(100, 50, null)).toBeNull()
    expect(estimateEta(100, 10, 0)).toBeNull()
  })
})

describe('pickErrorMessage', () => {
  it('prefers the real failure over trailing warnings', () => {
    const stderr = [
      '[h264_nvenc @ 0x1] Cannot load libcuda.so.1',
      '[out#0/null @ 0x2] Nothing was written into output file, because at least one of its streams received no packets.'
    ].join('\n')
    expect(pickErrorMessage(stderr)).toBe('[h264_nvenc @ 0x1] Cannot load libcuda.so.1')
  })

  it('falls back to the last line and then to the fallback', () => {
    expect(pickErrorMessage('line one\nline two')).toBe('line two')
    expect(pickErrorMessage('', 'fallback')).toBe('fallback')
  })
})
