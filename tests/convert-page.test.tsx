// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import '../src/renderer/src/i18n'
import ConvertPage from '../src/renderer/src/components/ConvertPage'
import type {
  AppState,
  ConvertOptions,
  InterfaceMode,
  JobInfo,
  MediaInfo,
  MediaStreamInfo,
  OutputTarget,
  Settings
} from '../src/shared/types'

function stream(index: number, type: MediaStreamInfo['type'], codec: string): MediaStreamInfo {
  return {
    index,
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
    isDefault: false,
    attachedPic: false
  }
}

const VIDEO = stream(0, 'video', 'h264')
const AUDIO = stream(1, 'audio', 'aac')

const MEDIA: MediaInfo = {
  path: '/in/clip.mp4',
  name: 'clip.mp4',
  sizeBytes: 1024,
  durationSec: 60,
  formatName: 'mp4',
  formatLongName: 'QuickTime / MOV',
  bitRate: 0,
  streams: [VIDEO, AUDIO],
  video: VIDEO,
  audio: AUDIO,
  coverArt: null,
  subtitleCount: 0,
  error: null
}

const TARGET: OutputTarget = {
  id: 'mp4-h264',
  group: 'video',
  label: 'MP4 (H.264 + AAC)',
  container: 'mp4',
  extension: 'mp4',
  videoEncoder: 'libx264',
  family: 'h264',
  audioEncoder: 'aac',
  lossless: false,
  available: true
}

const OPTIONS: ConvertOptions = {
  targetId: 'mp4-h264',
  quality: 'balanced',
  resolution: 'source',
  hardware: 'auto',
  remux: false,
  sizeTargetMb: null,
  aspect: 'source',
  presetId: null,
  audioTracks: 'first',
  subtitleTracks: 'all',
  trimStartSec: null,
  trimEndSec: null,
  normalizeAudio: false,
  rotate: 0,
  hdrMode: 'auto'
}

const SETTINGS: Settings = {
  language: 'en',
  interfaceMode: 'simple',
  outputMode: 'source',
  outputDir: null,
  namingTemplate: '{name}',
  collision: 'rename',
  concurrency: 1,
  hardware: 'auto',
  ffmpegPath: null,
  deleteSource: false,
  restoreQueue: true,
  openOutputWhenDone: false,
  notifyOnFinish: true
}

const JOB: JobInfo = {
  id: 'job-1',
  inputPath: '/in/clip.mp4',
  inputName: 'clip.mp4',
  inputSizeBytes: 1024,
  outputPath: '/in/clip-converted.mp4',
  outputName: 'clip-converted.mp4',
  media: MEDIA,
  kind: 'video',
  options: OPTIONS,
  remuxPossible: false,
  status: 'queued',
  progress: {
    percent: 0,
    speed: null,
    fps: null,
    outTimeSec: 0,
    totalSizeBytes: 0,
    etaSec: null
  },
  command: 'ffmpeg -i clip.mp4 clip-converted.mp4',
  log: '',
  error: null,
  createdAt: 0,
  startedAt: null,
  finishedAt: null
}

const STATE: AppState = {
  settings: SETTINGS,
  version: '1.7.0',
  engine: {
    available: true,
    source: 'bundled',
    ffmpegPath: 'ffmpeg',
    ffprobePath: 'ffprobe',
    version: '',
    videoEncoders: [],
    audioEncoders: [],
    muxers: [],
    hardware: { vaapiDevice: null, hwaccels: [], accelerators: [], detectedAt: 0 },
    error: null
  },
  targets: [TARGET]
}

function renderPage(mode: InterfaceMode) {
  return render(
    <ConvertPage
      state={STATE}
      queue={{ started: false, jobs: [JOB] }}
      notify={() => undefined}
      onRefresh={async () => undefined}
      onOpenSettings={() => undefined}
      mode={mode}
    />
  )
}

describe('ConvertPage interface views', () => {
  it('shows selection, estimates, details, and bulk actions only in the advanced view', () => {
    const { container, rerender } = renderPage('advanced')
    expect(container.querySelector('.job-card.is-simple')).toBeNull()
    expect(container.querySelector('.job-check input')).toBeTruthy()
    expect(container.querySelector('[data-action="preview"]')).toBeTruthy()
    expect(container.querySelector('[data-action="details"]')).toBeTruthy()
    expect(container.querySelector('[data-action="estimate"]')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Clear finished' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Cancel all' })).toBeTruthy()
    expect(container.querySelector('.options-panel.is-simple')).toBeNull()

    rerender(
      <ConvertPage
        state={STATE}
        queue={{ started: false, jobs: [JOB] }}
        notify={() => undefined}
        onRefresh={async () => undefined}
        onOpenSettings={() => undefined}
        mode="simple"
      />
    )

    expect(container.querySelector('.job-card.is-simple')).toBeTruthy()
    expect(container.querySelector('.job-check')).toBeNull()
    expect(container.querySelector('[data-action="preview"]')).toBeNull()
    expect(container.querySelector('[data-action="details"]')).toBeNull()
    expect(container.querySelector('[data-action="estimate"]')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Clear finished' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Cancel all' })).toBeNull()
    expect(container.querySelector('.options-panel.is-simple')).toBeTruthy()
    expect(screen.getByText(/Switch to Advanced in the top bar/)).toBeTruthy()
    expect(container.querySelector('[data-action="cancel"]')).toBeTruthy()
    expect(container.querySelector('[data-action="remove"]')).toBeTruthy()
  })

  it('clears the selection when the simple view is opened', () => {
    const { container, rerender } = renderPage('advanced')
    fireEvent.click(container.querySelector('.job-check input') as HTMLInputElement)
    expect(container.querySelector('.job-card.is-selected')).toBeTruthy()

    rerender(
      <ConvertPage
        state={STATE}
        queue={{ started: false, jobs: [JOB] }}
        notify={() => undefined}
        onRefresh={async () => undefined}
        onOpenSettings={() => undefined}
        mode="simple"
      />
    )
    expect(container.querySelector('.job-card.is-selected')).toBeNull()
    expect(container.querySelector('.job-check')).toBeNull()
  })
})
