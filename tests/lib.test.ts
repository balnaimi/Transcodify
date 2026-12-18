import { describe, it, expect } from 'vitest'
import {
  errorText,
  formatBytes,
  formatDuration,
  formatFps,
  formatSpeed,
  getErrorMessage
} from '../src/renderer/src/lib'

describe('formatBytes', () => {
  it('formats byte sizes', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB')
    expect(formatBytes(null)).toBe('\u2014')
    expect(formatBytes(0)).toBe('\u2014')
  })
})

describe('formatDuration', () => {
  it('formats seconds as timecode', () => {
    expect(formatDuration(0)).toBe('0:00')
    expect(formatDuration(65)).toBe('1:05')
    expect(formatDuration(3661)).toBe('1:01:01')
    expect(formatDuration(null)).toBe('\u2014')
  })
})

describe('formatSpeed and formatFps', () => {
  it('formats encode speed and frame rate', () => {
    expect(formatSpeed(1.234)).toBe('1.23x')
    expect(formatSpeed(null)).toBe('\u2014')
    expect(formatFps(29.97)).toBe('29.97 fps')
    expect(formatFps(30)).toBe('30 fps')
  })
})

describe('errorText', () => {
  const translate = (key: string): string => `t:${key}`

  it('translates known codes', () => {
    expect(errorText(translate, 'engine-missing')).toBe('t:errors.engine-missing')
  })

  it('maps the failures users hit most often to clear messages', () => {
    expect(errorText(translate, 'Invalid data found when processing input')).toBe(
      't:errors.unreadable'
    )
    expect(errorText(translate, 'moov atom not found')).toBe('t:errors.unreadable')
    expect(errorText(translate, 'Permission denied')).toBe('t:errors.permission')
    expect(errorText(translate, 'No space left on device')).toBe('t:errors.no-space')
    expect(errorText(translate, 'Unknown encoder libx999')).toBe('t:errors.encoder-missing')
  })

  it('passes unusual errors through unchanged', () => {
    expect(errorText(translate, 'something very unusual happened')).toBe(
      'something very unusual happened'
    )
  })

  it('falls back for empty input', () => {
    expect(errorText(translate, '')).toBe('t:errors.generic')
  })
})

describe('getErrorMessage', () => {
  it('unwraps IPC error prefixes', () => {
    expect(getErrorMessage(new Error('Error: boom'))).toBe('boom')
    expect(getErrorMessage('plain')).toBe('plain')
  })
})
