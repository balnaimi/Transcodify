import { describe, it, expect } from 'vitest'
import {
  decodeMediaUrl,
  encodeMediaUrl,
  extensionOf,
  mimeFor,
  parseRange,
  previewSupport
} from '../src/main/media/format'
import type { MediaInfo, MediaStreamInfo } from '../src/shared/types'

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

function media(name: string, video: string | null, audio: string | null): MediaInfo {
  return {
    path: `/in/${name}`,
    name,
    sizeBytes: 1,
    durationSec: 1,
    formatName: '',
    formatLongName: '',
    bitRate: 0,
    streams: [],
    video: video ? stream('video', video) : null,
    audio: audio ? stream('audio', audio) : null,
    coverArt: null,
    subtitleCount: 0,
    error: null
  }
}

describe('mimeFor', () => {
  it('maps the extensions the player can stream', () => {
    expect(mimeFor('/a/b.mp4')).toBe('video/mp4')
    expect(mimeFor('/a/b.MP3')).toBe('audio/mpeg')
    expect(mimeFor('/a/b.m4a')).toBe('audio/mp4')
    expect(mimeFor('/a/b.mkv')).toBe('video/x-matroska')
    expect(mimeFor('/a/b.opus')).toBe('audio/ogg')
    expect(mimeFor('/a/b.unknown')).toBe('application/octet-stream')
  })

  it('reads the extension of non-Latin names', () => {
    expect(extensionOf('\u0623\u063a\u0646\u064a\u0629 \u0639\u0631\u0628\u064a\u0629.mp3')).toBe(
      'mp3'
    )
    expect(
      extensionOf(
        '/\u0645\u062c\u0644\u062f/\u0645\u0644\u0641 \u0628\u062f\u0648\u0646 \u0627\u0645\u062a\u062f\u0627\u062f'
      )
    ).toBe('')
  })
})

describe('previewSupport', () => {
  it('allows the formats the embedded player handles', () => {
    expect(previewSupport(media('a.mp4', 'h264', 'aac')).playable).toBe(true)
    expect(previewSupport(media('a.webm', 'vp9', 'opus')).playable).toBe(true)
    expect(previewSupport(media('a.mp3', null, 'mp3')).playable).toBe(true)
    expect(previewSupport(media('a.flac', null, 'flac')).playable).toBe(true)
    expect(previewSupport(media('a.m4a', null, 'alac')).playable).toBe(true)
    expect(previewSupport(media('a.mp4', 'av1', 'opus')).playable).toBe(true)
  })

  it('accepts Matroska, which Electron demuxes', () => {
    expect(previewSupport(media('a.mkv', 'h264', 'aac')).playable).toBe(true)
    expect(previewSupport(media('a.ts', 'h264', 'aac')).playable).toBe(true)
  })

  it('rejects containers the embedded player cannot demux', () => {
    expect(previewSupport(media('a.avi', 'mpeg4', 'mp3')).reason).toBe('container')
    expect(previewSupport(media('a.wmv', 'wmv2', 'wmav2')).reason).toBe('container')
    expect(previewSupport(media('a.mpg', 'mpeg2video', 'mp2')).reason).toBe('container')
    // Matroska and WebM both report "matroska,webm"; the extension decides.
    expect(previewSupport(media('a.webm', 'vp8', 'vorbis')).playable).toBe(true)
  })

  it('rejects unsupported codecs inside a supported container', () => {
    expect(previewSupport(media('a.mp4', 'hevc', 'aac')).reason).toBe('video-codec')
    expect(previewSupport(media('a.mov', 'prores', 'pcm_s16le')).reason).toBe('video-codec')
    expect(previewSupport(media('a.mp4', 'h264', 'ac3')).reason).toBe('audio-codec')
  })

  it('reports missing files', () => {
    expect(previewSupport(null)).toEqual({ playable: false, reason: 'missing' })
  })
})

describe('parseRange', () => {
  const size = 1000

  it('handles open and closed ranges', () => {
    expect(parseRange('bytes=0-', size)).toEqual({ start: 0, end: 999 })
    expect(parseRange('bytes=100-199', size)).toEqual({ start: 100, end: 199 })
    expect(parseRange('bytes=900-2000', size)).toEqual({ start: 900, end: 999 })
  })

  it('handles suffix ranges', () => {
    expect(parseRange('bytes=-100', size)).toEqual({ start: 900, end: 999 })
    expect(parseRange('bytes=-5000', size)).toEqual({ start: 0, end: 999 })
  })

  it('returns null for malformed or unsatisfiable ranges', () => {
    expect(parseRange(null, size)).toBeNull()
    expect(parseRange('bytes=-', size)).toBeNull()
    expect(parseRange('items=0-10', size)).toBeNull()
    expect(parseRange('bytes=1000-', size)).toBeNull()
    expect(parseRange('bytes=500-100', size)).toBeNull()
    expect(parseRange('bytes=0-', 0)).toBeNull()
  })
})

describe('media URLs', () => {
  it('round-trips non-Latin names with spaces and hostile characters', () => {
    for (const filePath of [
      '/home/mrn/Downloads/\u0623\u063a\u0646\u064a\u0629 \u0639\u0631\u0628\u064a\u0629 [abc] (\u0662).mp3',
      '/in/100% sure#1?.mp4',
      '/in/emoji name.mp4',
      '/in/plain.mkv'
    ]) {
      const url = encodeMediaUrl(filePath)
      expect(url.startsWith('transcodify-media://local/')).toBe(true)
      expect(decodeMediaUrl(url)).toBe(filePath)
    }
  })

  it('ignores foreign or broken URLs', () => {
    expect(decodeMediaUrl('file:///etc/passwd')).toBeNull()
    expect(decodeMediaUrl('https://example.com/x.mp4')).toBeNull()
    expect(decodeMediaUrl('transcodify-media://local/')).toBeNull()
  })
})
