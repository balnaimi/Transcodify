import { describe, expect, it } from 'vitest'
import { sampleWindow } from '../src/main/ffmpeg/estimate'

describe('sampleWindow', () => {
  it('takes a short representative slice from longer sources', () => {
    expect(sampleWindow(120, 0)).toEqual({ startSec: 12, durationSec: 5 })
  })

  it('stays inside the trimmed range and keeps a base offset', () => {
    expect(sampleWindow(6, 2)).toEqual({ startSec: 2.6, durationSec: 5 })
  })

  it('uses the whole short source and handles unknown durations', () => {
    expect(sampleWindow(3, 10)).toEqual({ startSec: 10, durationSec: 3 })
    expect(sampleWindow(0, 5)).toEqual({ startSec: 5, durationSec: 0 })
  })
})
