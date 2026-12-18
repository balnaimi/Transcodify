// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import '../src/renderer/src/i18n'
import JobOptionsPanel from '../src/renderer/src/components/JobOptionsPanel'
import type { ConvertOptions, JobKind, OutputTarget } from '../src/shared/types'

// The panel must never offer a conversion that cannot apply to the files it edits:
// an audio-only selection used to show every video container.

function target(id: string, group: 'video' | 'audio', label: string): OutputTarget {
  return {
    id,
    group,
    label,
    container: group === 'audio' ? 'mp3' : 'mp4',
    extension: group === 'audio' ? 'mp3' : 'mp4',
    videoEncoder: group === 'audio' ? null : 'libx264',
    family: group === 'audio' ? null : 'h264',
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
  audioTracks: 'first',
  keepSubtitles: false,
  trimStartSec: null,
  trimEndSec: null,
  normalizeAudio: false,
  rotate: 0
}

function renderPanel(kinds: JobKind[], options: Partial<ConvertOptions> = {}) {
  return render(
    <JobOptionsPanel
      targets={TARGETS}
      options={{ ...OPTIONS, ...options }}
      kinds={kinds}
      scope={kinds.length > 0 ? 'queue' : 'defaults'}
      count={kinds.length > 0 ? 1 : 0}
      onChange={() => undefined}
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

  it('hides audio and subtitle fields that do not apply to audio-only files', () => {
    renderPanel(['audio'], { targetId: 'mp3' })
    expect(screen.queryByLabelText(/Audio tracks/)).toBeNull()
    expect(screen.queryByLabelText(/Subtitles/)).toBeNull()
    expect(screen.getByLabelText(/Normalize loudness/)).toBeTruthy()
  })

  it('offers everything when there is nothing to constrain', () => {
    renderPanel([])
    const options = screen.getAllByRole('option').map((item) => item.textContent)
    expect(options).toContain('MP4 (H.264 + AAC)')
    expect(options).toContain('MP3')
  })
})
