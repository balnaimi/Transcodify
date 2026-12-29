// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import '../src/renderer/src/i18n'
import JobOptionsPanel from '../src/renderer/src/components/JobOptionsPanel'
import type {
  ConvertOptions,
  JobKind,
  MediaInfo,
  MediaStreamInfo,
  OutputTarget
} from '../src/shared/types'

// The panel must never offer a conversion that cannot apply to the files it edits:
// an audio-only selection used to show every video container.

function target(
  id: string,
  group: 'video' | 'audio',
  label: string,
  container: string = id === 'mkv-h265' ? 'matroska' : group === 'audio' ? 'mp3' : 'mp4'
): OutputTarget {
  return {
    id,
    group,
    label,
    container,
    extension: container === 'matroska' ? 'mkv' : container,
    videoEncoder: group === 'audio' ? null : id === 'mkv-h265' ? 'libx265' : 'libx264',
    family: group === 'audio' ? null : id === 'mkv-h265' ? 'hevc' : 'h264',
    audioEncoder: group === 'audio' ? 'libmp3lame' : 'aac',
    lossless: false,
    available: true
  }
}

const TARGETS: OutputTarget[] = [
  target('mp4-h264', 'video', 'MP4 (H.264 + AAC)'),
  target('mkv-h265', 'video', 'MKV (H.265/HEVC + AAC)'),
  target('mp3', 'audio', 'MP3'),
  target('flac', 'audio', 'FLAC (lossless)')
]

const OPTIONS: ConvertOptions = {
  targetId: 'mp3',
  quality: 'balanced',
  resolution: 'source',
  hardware: 'auto',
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

function stream(
  index: number,
  type: MediaStreamInfo['type'],
  codec: string,
  title: string,
  language: string
): MediaStreamInfo {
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
    language,
    title,
    isDefault: false,
    attachedPic: false
  }
}

const VIDEO_MEDIA: MediaInfo = (() => {
  const video = stream(0, 'video', 'h264', '', '')
  const english = stream(1, 'audio', 'aac', 'English', 'eng')
  const arabic = stream(2, 'audio', 'aac', 'Arabic', 'ara')
  const subtitles = stream(3, 'subtitle', 'subrip', 'English subtitles', 'eng')
  const imageSubtitles = stream(4, 'subtitle', 'hdmv_pgs_subtitle', 'Image subtitles', 'ara')
  const streams = [video, english, arabic, subtitles, imageSubtitles]
  return {
    path: '/in/movie.mkv',
    name: 'movie.mkv',
    sizeBytes: 1024,
    durationSec: 60,
    formatName: 'matroska',
    formatLongName: 'Matroska',
    bitRate: 0,
    streams,
    video,
    audio: english,
    coverArt: null,
    subtitleCount: 2,
    error: null
  }
})()

const HDR_MEDIA: MediaInfo = (() => {
  const video: MediaStreamInfo = {
    ...VIDEO_MEDIA.video!,
    pixelFormat: 'yuv420p10le',
    bitDepth: 10,
    colorRange: 'tv',
    colorSpace: 'bt2020nc',
    colorTransfer: 'smpte2084',
    colorPrimaries: 'bt2020'
  }
  return {
    ...VIDEO_MEDIA,
    video,
    streams: VIDEO_MEDIA.streams.map((stream) => (stream.index === video.index ? video : stream))
  }
})()

function renderPanel(
  kinds: JobKind[],
  options: Partial<ConvertOptions> = {},
  media: MediaInfo | null = null,
  onChange: (patch: Partial<ConvertOptions>) => void = () => undefined,
  simple = false
) {
  return render(
    <JobOptionsPanel
      targets={TARGETS}
      options={{ ...OPTIONS, ...options }}
      kinds={kinds}
      scope={kinds.length > 0 ? 'queue' : 'defaults'}
      count={kinds.length > 0 ? 1 : 0}
      media={media}
      simple={simple}
      onChange={onChange}
      onClearSelection={() => undefined}
    />
  )
}

describe('JobOptionsPanel', () => {
  it('offers only audio formats for an audio file', () => {
    renderPanel(['audio'])
    const options = screen.getAllByRole('option').map((item) => item.textContent)
    expect(options).toContain('MP3')
    expect(options).toContain('FLAC (lossless)')
    expect(options).not.toContain('MP4 (H.264 + AAC)')
    expect(options).not.toContain('MKV (H.265/HEVC + AAC)')
  })

  it('hides the resolution control for audio files', () => {
    renderPanel(['audio'])
    expect(screen.queryByLabelText(/Resolution/)).toBeNull()
  })

  it('offers both video and audio formats for a video file', () => {
    renderPanel(['video'])
    const options = screen.getAllByRole('option').map((item) => item.textContent)
    expect(options).toContain('MP4 (H.264 + AAC)')
    expect(options).toContain('MP3')
  })

  it('keeps the resolution control for video files', () => {
    renderPanel(['video'])
    expect(screen.getByLabelText(/Resolution/)).toBeTruthy()
  })

  it('offers video formats for a video without audio', () => {
    renderPanel(['video-only'])
    const options = screen.getAllByRole('option').map((item) => item.textContent)
    expect(options).toContain('MP4 (H.264 + AAC)')
  })

  it('shows the selected target of the file being edited', () => {
    renderPanel(['audio'], { targetId: 'flac' })
    expect((screen.getByLabelText(/Format/) as HTMLSelectElement).value).toBe('flac')
  })

  it('blocks format changes for a mixed selection', () => {
    renderPanel(['audio', 'video'])
    const select = screen.getByLabelText(/Format/) as HTMLSelectElement
    expect(select.disabled).toBe(true)
  })

  it('offers track, subtitle and trim controls for video files', () => {
    renderPanel(['video'], { targetId: 'mp4-h264' })
    expect(screen.getByLabelText(/Audio tracks/)).toBeTruthy()
    expect(screen.getByLabelText(/Subtitles/)).toBeTruthy()
    expect(screen.getByLabelText(/Rotate/)).toBeTruthy()
    expect(screen.getByLabelText(/Trim start/)).toBeTruthy()
    expect(screen.getByLabelText(/Trim end/)).toBeTruthy()
    expect(screen.getByLabelText(/Normalize loudness/)).toBeTruthy()
  })

  it('disables track controls that remux mode cannot honour', () => {
    renderPanel(['video'], { targetId: 'mp4-h264', remux: true })
    expect((screen.getByLabelText(/Audio tracks/) as HTMLSelectElement).disabled).toBe(true)
    expect((screen.getByLabelText(/Subtitles/) as HTMLSelectElement).disabled).toBe(true)
    expect((screen.getByLabelText(/Rotate/) as HTMLSelectElement).disabled).toBe(true)
    expect((screen.getByLabelText(/Normalize loudness/) as HTMLInputElement).disabled).toBe(true)
  })

  it('keeps audio track controls but hides subtitle fields for audio-only files', () => {
    renderPanel(['audio'], { targetId: 'mp3' })
    expect(screen.getByLabelText(/Audio tracks/)).toBeTruthy()
    expect(screen.queryByLabelText(/Subtitles/)).toBeNull()
    expect(screen.getByLabelText(/Normalize loudness/)).toBeTruthy()
  })

  it('lists the real audio and subtitle tracks of a single file', () => {
    renderPanel(['video'], { targetId: 'mp4-h264' }, VIDEO_MEDIA)
    const audio = screen.getByLabelText(/Audio tracks/) as HTMLSelectElement
    const audioOptions = Array.from(audio.options).map((option) => option.textContent)
    expect(audioOptions).toContain('Track 1 · English · aac')
    expect(audioOptions).toContain('Track 2 · Arabic · aac')

    const subtitles = screen.getByLabelText(/Subtitles/) as HTMLSelectElement
    const options = Array.from(subtitles.options)
    expect(options.map((option) => option.textContent)).toContain(
      'Track 1 · English subtitles · subrip'
    )
    expect(options.find((option) => option.value === '4')?.disabled).toBe(true)
  })

  it('allows image-based subtitle tracks only in containers that can copy them', () => {
    renderPanel(['video'], { targetId: 'mkv-h265' }, VIDEO_MEDIA)
    const subtitles = screen.getByLabelText(/Subtitles/) as HTMLSelectElement
    const image = Array.from(subtitles.options).find((option) => option.value === '4')
    expect(image?.disabled).toBe(false)
  })

  it('applies a selected audio or subtitle track on its own', () => {
    const onChange = vi.fn()
    renderPanel(['video'], { targetId: 'mp4-h264' }, VIDEO_MEDIA, onChange)
    fireEvent.change(screen.getByLabelText(/Audio tracks/), { target: { value: '2' } })
    expect(onChange).toHaveBeenLastCalledWith({ audioTracks: 2 })
    fireEvent.change(screen.getByLabelText(/Subtitles/), { target: { value: '3' } })
    expect(onChange).toHaveBeenLastCalledWith({ subtitleTracks: 3 })
  })

  it('keeps per-file track choices out of unrelated batch edits', () => {
    const onChange = vi.fn()
    renderPanel(
      ['video'],
      { targetId: 'mp4-h264', audioTracks: 2, subtitleTracks: 3 },
      null,
      onChange
    )
    expect(screen.getAllByRole('option', { name: 'Per-file choice' })).toHaveLength(2)
    fireEvent.change(screen.getByLabelText(/Quality/), { target: { value: 'high' } })
    expect(onChange).toHaveBeenCalledTimes(1)
    const patch = onChange.mock.calls[0][0] as Partial<ConvertOptions>
    expect(patch).toMatchObject({ quality: 'high', presetId: 'telegram' })
    expect(patch).not.toHaveProperty('audioTracks')
    expect(patch).not.toHaveProperty('subtitleTracks')
  })

  it('offers specific audio tracks when extracting audio', () => {
    renderPanel(['video'], { targetId: 'mp3' }, VIDEO_MEDIA)
    const audio = screen.getByLabelText(/Audio tracks/) as HTMLSelectElement
    const labels = Array.from(audio.options).map((option) => option.textContent)
    expect(labels).toContain('Track 2 · Arabic · aac')
    expect(labels).not.toContain('All tracks')
  })

  it('offers HDR handling only for targets that can keep high-bit-depth color', () => {
    const first = renderPanel(['video'], { targetId: 'mkv-h265' }, HDR_MEDIA)
    const select = screen.getByLabelText(/HDR/) as HTMLSelectElement
    expect(select).toBeTruthy()
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual([
      'Keep when supported',
      'Convert to SDR'
    ])

    first.unmount()

    const second = renderPanel(['video'], { targetId: 'mp4-h264' }, HDR_MEDIA)
    expect(screen.queryByLabelText(/HDR/)).toBeNull()
    expect(screen.getByText(/can't keep HDR/)).toBeTruthy()
    second.unmount()

    renderPanel(['video'], { targetId: 'mkv-h265' }, VIDEO_MEDIA)
    expect(screen.queryByLabelText(/HDR/)).toBeNull()
  })

  it('lets batch/default settings pick HDR handling before files are known', () => {
    renderPanel(['video'], { targetId: 'mkv-h265' }, null)
    expect(screen.getByLabelText(/HDR/)).toBeTruthy()
  })

  it('applies an HDR selection on its own and disables it while remuxing', () => {
    const onChange = vi.fn()
    const first = renderPanel(['video'], { targetId: 'mkv-h265' }, HDR_MEDIA, onChange)
    fireEvent.change(screen.getByLabelText(/HDR/), { target: { value: 'sdr' } })
    expect(onChange).toHaveBeenLastCalledWith({ hdrMode: 'sdr' })
    first.unmount()

    render(
      <JobOptionsPanel
        targets={TARGETS}
        options={{ ...OPTIONS, targetId: 'mkv-h265', remux: true }}
        kinds={['video']}
        scope="queue"
        count={1}
        media={HDR_MEDIA}
        onChange={() => undefined}
        onClearSelection={() => undefined}
      />
    )
    expect((screen.getByLabelText(/HDR/) as HTMLSelectElement).disabled).toBe(true)
  })

  it('offers everything when there is nothing to constrain', () => {
    renderPanel([])
    const options = screen.getAllByRole('option').map((item) => item.textContent)
    expect(options).toContain('MP4 (H.264 + AAC)')
    expect(options).toContain('MP3')
  })

  it('keeps the simple view to preset, format, and quality', () => {
    const { container } = renderPanel(
      ['video'],
      { targetId: 'mp4-h264' },
      VIDEO_MEDIA,
      undefined,
      true
    )
    expect(container.querySelector('.options-panel.is-simple')).toBeTruthy()
    expect(screen.getByLabelText(/Preset/)).toBeTruthy()
    expect(screen.getByLabelText(/Format/)).toBeTruthy()
    expect(screen.getByLabelText(/Quality/)).toBeTruthy()
    expect(screen.getByText(/available in the Advanced view/)).toBeTruthy()
    expect(screen.queryByLabelText(/Resolution/)).toBeNull()
    expect(screen.queryByLabelText(/Acceleration/)).toBeNull()
    expect(screen.queryByLabelText(/Copy without re-encoding/)).toBeNull()
    expect(screen.queryByText('Target an output size')).toBeNull()
    expect(screen.queryByLabelText(/Audio tracks/)).toBeNull()
    expect(screen.queryByLabelText(/Subtitles/)).toBeNull()
    expect(screen.queryByLabelText(/Normalize loudness/)).toBeNull()
    expect(screen.queryByLabelText(/HDR/)).toBeNull()
    expect(screen.queryByLabelText(/Trim start/)).toBeNull()
  })
})
