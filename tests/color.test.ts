import { describe, expect, it } from 'vitest'
import {
  isHdrVideo,
  pixelFormatBitDepth,
  resolveVideoColor,
  supportsHighBitDepth,
  videoBitDepth
} from '../src/shared/color'
import type { OutputTarget } from '../src/shared/types'

function video(overrides: Record<string, unknown> = {}) {
  return {
    index: 0,
    type: 'video' as const,
    codec: 'hevc',
    codecLong: '',
    profile: '',
    width: 3840,
    height: 2160,
    fps: 24,
    pixelFormat: 'yuv420p10le',
    bitDepth: 10,
    colorRange: 'tv',
    colorSpace: 'bt2020nc',
    colorTransfer: 'smpte2084',
    colorPrimaries: 'bt2020',
    sampleRate: null,
    channels: null,
    channelLayout: '',
    bitRate: null,
    language: '',
    title: '',
    isDefault: true,
    attachedPic: false,
    ...overrides
  }
}

function target(videoEncoder: string | null, group: 'video' | 'audio' = 'video'): OutputTarget {
  return {
    id: 'target',
    group,
    label: 'target',
    container: group === 'audio' ? 'mp3' : 'mp4',
    extension: group === 'audio' ? 'mp3' : 'mp4',
    videoEncoder: group === 'audio' ? null : videoEncoder,
    family: group === 'audio' ? null : 'hevc',
    audioEncoder: group === 'audio' ? 'libmp3lame' : 'aac',
    lossless: false,
    available: true
  }
}

describe('color helpers', () => {
  it('reads bit depth from pixel formats and explicit values', () => {
    expect(pixelFormatBitDepth('yuv420p')).toBe(8)
    expect(pixelFormatBitDepth('nv12')).toBe(8)
    expect(pixelFormatBitDepth('yuv420p10le')).toBe(10)
    expect(pixelFormatBitDepth('p010le')).toBe(10)
    expect(pixelFormatBitDepth('yuv444p12le')).toBe(12)
    expect(pixelFormatBitDepth('')).toBeNull()
    expect(videoBitDepth(video({ pixelFormat: 'yuv420p', bitDepth: null }))).toBe(8)
    expect(videoBitDepth(video({ pixelFormat: 'yuv444p10le', bitDepth: null }))).toBe(10)
  })

  it('recognises HDR10 and HLG transfer functions', () => {
    expect(isHdrVideo(video())).toBe(true)
    expect(isHdrVideo(video({ colorTransfer: 'arib-std-b67' }))).toBe(true)
    expect(isHdrVideo(video({ colorTransfer: 'bt709' }))).toBe(false)
    expect(isHdrVideo(null)).toBe(false)
  })

  it('recognises 10-bit-capable encoders only', () => {
    expect(supportsHighBitDepth(target('libx265'))).toBe(true)
    expect(supportsHighBitDepth(target('libsvtav1'))).toBe(true)
    expect(supportsHighBitDepth(target('libvpx-vp9'))).toBe(true)
    expect(supportsHighBitDepth(target('libx264'))).toBe(false)
    expect(supportsHighBitDepth(target('libmp3lame'))).toBe(false)
    expect(supportsHighBitDepth(target(null, 'audio'))).toBe(false)
  })

  it('chooses preserve, tone-map, and downconvert paths', () => {
    expect(resolveVideoColor(video(), target('libx265'), 'auto')).toMatchObject({
      outputBitDepth: 10,
      preserveHdr: true,
      toneMap: false
    })
    expect(resolveVideoColor(video(), target('libx264'), 'auto')).toMatchObject({
      outputBitDepth: 8,
      preserveHdr: false,
      toneMap: true
    })
    expect(resolveVideoColor(video(), target('libx265'), 'sdr')).toMatchObject({
      outputBitDepth: 8,
      toneMap: true
    })
    expect(
      resolveVideoColor(
        video({ colorTransfer: 'bt709', colorPrimaries: 'bt709', colorSpace: 'bt709' }),
        target('libx265'),
        'auto'
      )
    ).toMatchObject({ outputBitDepth: 10, preserveHdr: false, toneMap: false })
    expect(
      resolveVideoColor(
        video({ pixelFormat: 'yuv420p', bitDepth: 8, colorTransfer: 'bt709' }),
        target('libx265'),
        'auto'
      )
    ).toMatchObject({ outputBitDepth: 8, toneMap: false })
  })
})
