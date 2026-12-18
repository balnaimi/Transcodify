import { describe, it, expect } from 'vitest'
import {
  adaptOptions,
  defaultTargetId,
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
  remux: false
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
