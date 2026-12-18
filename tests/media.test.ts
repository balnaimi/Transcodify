import { describe, it, expect } from 'vitest'
import {
  adaptOptions,
  defaultTargetId,
  effectiveDuration,
  normalizeConvertOptions,
  subtitleEncoder,
  subtitleSupport,
  supportsMultipleAudioTracks,
  trimWindow,
  hasAudioStream,
  hasVideoStream,
  isTargetCompatible,
  jobKind,
  selectionAllowsTargetChange,
  selectionHasVideo,
  targetsForKind,
  targetsForKinds
} from '../src/shared/media'
import type {
  ConvertOptions,
  JobKind,
  MediaInfo,
  MediaStreamInfo,
  OutputTarget
} from '../src/shared/types'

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

function media(withVideo: boolean, withAudio: boolean): MediaInfo {
  const video = withVideo ? stream('video', 'h264') : null
  const audio = withAudio ? stream('audio', 'aac') : null
  return {
    path: '/in/a.mkv',
    name: 'a.mkv',
    sizeBytes: 1,
    durationSec: 10,
    formatName: 'matroska',
    formatLongName: '',
    bitRate: 0,
    streams: [video, audio].filter((item): item is MediaStreamInfo => item !== null),
    video,
    audio,
    coverArt: null,
    subtitleCount: 0,
    error: null
  }
}

function target(id: string, group: 'video' | 'audio', available = true): OutputTarget {
  return {
    id,
    group,
    label: id,
    container: group === 'audio' ? 'mp3' : 'mp4',
    extension: group === 'audio' ? 'mp3' : 'mp4',
    videoEncoder: group === 'audio' ? null : 'libx264',
    family: group === 'audio' ? null : 'h264',
    audioEncoder: group === 'audio' ? 'libmp3lame' : 'aac',
    lossless: false,
    available
  }
}

function containerTarget(
  container: string,
  group: 'video' | 'audio' = 'video',
  audioEncoder: string | null = group === 'audio' ? 'libmp3lame' : 'aac'
): OutputTarget {
  return {
    id: `${container}-test`,
    group,
    label: container,
    container,
    extension: container,
    videoEncoder: group === 'audio' ? null : 'libx264',
    family: group === 'audio' ? null : 'h264',
    audioEncoder,
    lossless: false,
    available: true
  }
}

const TARGETS: OutputTarget[] = [
  target('mp4-h264', 'video'),
  target('mkv-h265', 'video'),
  target('webm-vp9', 'video', false),
  target('mp3', 'audio'),
  target('flac', 'audio'),
  target('wav-pcm16', 'audio')
]

const BASE: ConvertOptions = {
  targetId: 'mp4-h264',
  quality: 'balanced',
  resolution: '1080',
  hardware: 'auto',
  remux: false,
  audioTracks: 'first',
  subtitleTracks: 'none',
  trimStartSec: null,
  trimEndSec: null,
  normalizeAudio: false,
  rotate: 0,
  hdrMode: 'auto'
}

describe('jobKind', () => {
  it('classifies video, silent video and audio', () => {
    expect(jobKind(media(true, true))).toBe('video')
    expect(jobKind(media(true, false))).toBe('video-only')
    expect(jobKind(media(false, true))).toBe('audio')
    expect(jobKind(null)).toBe('unknown')
  })

  it('treats a file whose only picture is cover art as audio', () => {
    const song = media(false, true)
    const cover = { ...stream('video', 'png'), attachedPic: true, width: 320, height: 320 }
    song.streams = [...song.streams, cover]
    song.coverArt = cover
    expect(jobKind(song)).toBe('audio')
    expect(defaultTargetId(TARGETS, jobKind(song))).toBe('mp3')
    expect(targetsForKind(TARGETS, jobKind(song)).every((item) => item.group === 'audio')).toBe(
      true
    )
  })

  it('reports stream presence', () => {
    expect(hasVideoStream('video')).toBe(true)
    expect(hasVideoStream('audio')).toBe(false)
    expect(hasAudioStream('video-only')).toBe(false)
    expect(hasAudioStream('audio')).toBe(true)
  })
})

describe('targetsForKind', () => {
  it('offers audio targets only for audio files', () => {
    expect(targetsForKind(TARGETS, 'audio').every((item) => item.group === 'audio')).toBe(true)
    expect(targetsForKind(TARGETS, 'video').length).toBe(TARGETS.length)
    expect(targetsForKind(TARGETS, 'video-only').length).toBe(TARGETS.length)
  })
})

describe('defaultTargetId', () => {
  it('never picks a video container for an audio file', () => {
    expect(defaultTargetId(TARGETS, 'audio')).toBe('mp3')
    expect(defaultTargetId(TARGETS, 'video')).toBe('mp4-h264')
    expect(defaultTargetId(TARGETS, 'video-only')).toBe('mp4-h264')
  })

  it('falls back to the first available target of the right group', () => {
    const audioOnly = TARGETS.filter((item) => item.group === 'audio' && item.id !== 'mp3')
    expect(defaultTargetId(audioOnly, 'audio')).toBe('flac')
  })

  it('returns an empty id when nothing is available', () => {
    expect(defaultTargetId([], 'audio')).toBe('')
  })
})

describe('isTargetCompatible', () => {
  it('rejects video targets for audio sources', () => {
    expect(isTargetCompatible(TARGETS[0], 'audio')).toBe(false)
    expect(isTargetCompatible(TARGETS[3], 'audio')).toBe(true)
    expect(isTargetCompatible(undefined, 'video')).toBe(false)
  })
})

describe('adaptOptions', () => {
  it('switches an audio file to an audio target and drops the resolution', () => {
    const result = adaptOptions(BASE, 'audio', TARGETS)
    expect(result.targetId).toBe('mp3')
    expect(result.resolution).toBe('source')
    expect(result.quality).toBe('balanced')
  })

  it('keeps a valid target and resolution for video files', () => {
    const result = adaptOptions({ ...BASE, targetId: 'mkv-h265' }, 'video', TARGETS)
    expect(result.targetId).toBe('mkv-h265')
    expect(result.resolution).toBe('1080')
  })

  it('does not mutate the input', () => {
    const input: ConvertOptions = { ...BASE }
    adaptOptions(input, 'audio', TARGETS)
    expect(input.targetId).toBe('mp4-h264')
    expect(input.resolution).toBe('1080')
  })

  it('clears advanced options that no longer apply to the file kind', () => {
    const advanced: ConvertOptions = {
      ...BASE,
      resolution: '1080',
      audioTracks: 'all',
      subtitleTracks: 'all',
      normalizeAudio: true,
      rotate: 90
    }
    const audio = adaptOptions(advanced, 'audio', TARGETS)
    expect(audio.targetId).toBe('mp3')
    expect(audio.audioTracks).toBe('first')
    expect(audio.subtitleTracks).toBe('none')
    expect(audio.normalizeAudio).toBe(true)
    expect(audio.rotate).toBe(0)

    const silent = adaptOptions(advanced, 'video-only', TARGETS)
    expect(silent.audioTracks).toBe('first')
    expect(silent.normalizeAudio).toBe(false)
    expect(silent.subtitleTracks).toBe('all')
    expect(silent.rotate).toBe(90)
  })
})

describe('track and subtitle compatibility', () => {
  it('offers multiple audio tracks only for containers that support them', () => {
    for (const container of ['mp4', 'mov', 'matroska', 'webm', 'mpegts']) {
      expect(supportsMultipleAudioTracks(containerTarget(container))).toBe(true)
    }
    expect(supportsMultipleAudioTracks(containerTarget('avi'))).toBe(false)
    expect(supportsMultipleAudioTracks(containerTarget('mp4', 'audio'))).toBe(false)
    expect(supportsMultipleAudioTracks(containerTarget('gif', 'video', null))).toBe(false)
  })

  it('detects subtitle support and the encoder used for it', () => {
    expect(subtitleSupport(containerTarget('matroska'))).toBe('copy')
    expect(subtitleSupport(containerTarget('mp4'))).toBe('text')
    expect(subtitleSupport(containerTarget('mov'))).toBe('text')
    expect(subtitleSupport(containerTarget('webm'))).toBe('text')
    expect(subtitleSupport(containerTarget('avi'))).toBe('none')
    expect(subtitleSupport(containerTarget('mp4', 'audio'))).toBe('none')
    expect(subtitleEncoder(containerTarget('matroska'))).toBe('copy')
    expect(subtitleEncoder(containerTarget('mp4'))).toBe('mov_text')
    expect(subtitleEncoder(containerTarget('webm'))).toBe('webvtt')
    expect(subtitleEncoder(containerTarget('avi'))).toBeNull()
  })

  it('drops combinations the target cannot honour', () => {
    const advanced: ConvertOptions = {
      ...BASE,
      audioTracks: 'all',
      subtitleTracks: 'all',
      trimStartSec: 2,
      trimEndSec: null,
      normalizeAudio: true,
      rotate: 90
    }
    const remux = normalizeConvertOptions(
      { ...advanced, remux: true, trimStartSec: null },
      containerTarget('matroska')
    )
    expect(remux.audioTracks).toBe('all')
    expect(remux.subtitleTracks).toBe('all')
    expect(remux.normalizeAudio).toBe(true)
    expect(remux.rotate).toBe(90)

    const audio = normalizeConvertOptions(advanced, target('mp3', 'audio'))
    expect(audio.audioTracks).toBe('first')
    expect(audio.subtitleTracks).toBe('none')
    expect(audio.normalizeAudio).toBe(true)
    expect(audio.rotate).toBe(0)

    const trimmed = normalizeConvertOptions(advanced, containerTarget('matroska'))
    expect(trimmed.subtitleTracks).toBe('all')
    expect(trimmed.audioTracks).toBe('all')
    expect(trimmed.trimStartSec).toBe(2)
    expect(trimmed.normalizeAudio).toBe(true)
    expect(trimmed.rotate).toBe(90)

    const avi = normalizeConvertOptions(advanced, containerTarget('avi'))
    expect(avi.audioTracks).toBe('first')
    expect(avi.subtitleTracks).toBe('none')
  })

  it('keeps specific track indexes for compatible targets and clears unusable ones', () => {
    const specific: ConvertOptions = {
      ...BASE,
      audioTracks: 2,
      subtitleTracks: 3,
      normalizeAudio: true,
      rotate: 90
    }
    const audio = normalizeConvertOptions(specific, target('mp3', 'audio'))
    expect(audio.audioTracks).toBe(2)
    expect(audio.subtitleTracks).toBe('none')
    expect(audio.normalizeAudio).toBe(true)

    const gif = normalizeConvertOptions(specific, containerTarget('gif', 'video', null))
    expect(gif.audioTracks).toBe('first')
    expect(gif.normalizeAudio).toBe(false)
    expect(gif.subtitleTracks).toBe('none')
    expect(gif.rotate).toBe(90)

    const matroska = normalizeConvertOptions(specific, containerTarget('matroska'))
    expect(matroska.audioTracks).toBe(2)
    expect(matroska.subtitleTracks).toBe(3)
    expect(matroska.normalizeAudio).toBe(true)
    expect(matroska.rotate).toBe(90)

    const legacyInput = { ...BASE, keepSubtitles: true } as ConvertOptions & {
      keepSubtitles?: boolean
    }
    delete legacyInput.subtitleTracks
    const legacy = normalizeConvertOptions(legacyInput, containerTarget('matroska'))
    expect(legacy.subtitleTracks).toBe('all')
    expect('keepSubtitles' in legacy).toBe(false)
  })

  it('normalizes HDR handling and resets it when the file has no video', () => {
    expect(
      normalizeConvertOptions({ ...BASE, hdrMode: 'sdr' }, target('mp4-h264', 'video')).hdrMode
    ).toBe('sdr')
    expect(
      normalizeConvertOptions(
        { ...BASE, hdrMode: 'invalid' as unknown as ConvertOptions['hdrMode'] },
        target('mp4-h264', 'video')
      ).hdrMode
    ).toBe('auto')
    expect(adaptOptions({ ...BASE, hdrMode: 'sdr' }, 'audio', TARGETS).hdrMode).toBe('auto')
  })

  it('computes trim windows and rejects empty ranges', () => {
    expect(trimWindow(10, { trimStartSec: null, trimEndSec: null })).toEqual({
      startSec: 0,
      durationSec: 10,
      applied: false
    })
    expect(trimWindow(10, { trimStartSec: 2, trimEndSec: 5 })).toEqual({
      startSec: 2,
      durationSec: 3,
      applied: true
    })
    expect(trimWindow(10, { trimStartSec: 4, trimEndSec: 99 })).toEqual({
      startSec: 4,
      durationSec: 6,
      applied: true
    })
    expect(trimWindow(10, { trimStartSec: 6, trimEndSec: 2 })).toEqual({
      startSec: 0,
      durationSec: 10,
      applied: false
    })
    expect(trimWindow(0, { trimStartSec: 5, trimEndSec: 8 })).toEqual({
      startSec: 5,
      durationSec: 3,
      applied: true
    })
    expect(effectiveDuration(10, { ...BASE, trimStartSec: 2, trimEndSec: 5 })).toBe(3)
    expect(effectiveDuration(10, BASE)).toBe(10)
  })
})

describe('selection helpers', () => {
  const kinds: JobKind[] = ['video', 'video-only']

  it('offers audio targets for an all-audio selection', () => {
    expect(targetsForKinds(TARGETS, ['audio']).every((item) => item.group === 'audio')).toBe(true)
    expect(targetsForKinds(TARGETS, kinds).length).toBe(TARGETS.length)
  })

  it('blocks target changes for a mixed selection', () => {
    expect(selectionAllowsTargetChange(['audio', 'video'])).toBe(false)
    expect(selectionAllowsTargetChange(['audio', 'audio'])).toBe(true)
    expect(selectionAllowsTargetChange(kinds)).toBe(true)
    expect(selectionAllowsTargetChange([])).toBe(true)
  })

  it('detects whether resolution matters', () => {
    expect(selectionHasVideo(['audio'])).toBe(false)
    expect(selectionHasVideo(['audio', 'video-only'])).toBe(true)
    expect(selectionHasVideo([])).toBe(true)
  })
})
