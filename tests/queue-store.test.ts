import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { setDataDir } from '../src/main/paths'
import {
  clearQueueFile,
  loadQueue,
  queueFilePath,
  resolveRestoredState,
  saveQueue,
  type PersistedJob
} from '../src/main/ffmpeg/queue-store'
import type { ConvertOptions, JobInfo } from '../src/shared/types'

const OPTIONS: ConvertOptions = {
  targetId: 'mp4-h264',
  quality: 'balanced',
  resolution: 'source',
  hardware: 'cpu',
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

function job(overrides: Partial<JobInfo> = {}): JobInfo {
  return {
    id: `job-${Math.random().toString(36).slice(2, 8)}`,
    inputPath: '/in/movie.mkv',
    inputName: 'movie.mkv',
    inputSizeBytes: 100,
    outputPath: '/out/movie.mp4',
    outputName: 'movie.mp4',
    media: null,
    kind: 'video',
    options: OPTIONS,
    remuxPossible: false,
    status: 'queued',
    progress: {
      percent: 12,
      speed: '2x',
      fps: 30,
      outTimeSec: 4,
      totalSizeBytes: 10,
      etaSec: 5
    },
    command: 'ffmpeg ...',
    log: 'log',
    error: null,
    createdAt: 1,
    startedAt: null,
    finishedAt: null,
    ...overrides
  }
}

function stored(overrides: Partial<PersistedJob> = {}): PersistedJob {
  return {
    id: 'stored-1',
    inputPath: '/in/movie.mkv',
    inputName: 'movie.mkv',
    inputSizeBytes: 100,
    outputPath: '/out/movie.mp4',
    outputName: 'movie.mp4',
    media: null,
    kind: 'video',
    options: OPTIONS,
    remuxPossible: false,
    status: 'queued',
    error: null,
    createdAt: 1,
    finishedAt: null,
    ...overrides
  }
}

let dir = ''

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'transcodify-queue-'))
  setDataDir(dir)
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('queue persistence', () => {
  it('round-trips the jobs that matter', () => {
    saveQueue([job({ status: 'queued' }), job({ status: 'done', finishedAt: 99 })])

    const loaded = loadQueue()
    expect(loaded).toHaveLength(2)
    expect(loaded[0].options).toEqual(OPTIONS)
    expect(loaded[1].status).toBe('done')
    expect(loaded[1].finishedAt).toBe(99)
    // Progress is runtime state and must not be restored as if it were live.
    expect('progress' in loaded[0]).toBe(false)
  })

  it('round-trips specific track indexes and the paused state', () => {
    saveQueue([
      job({
        options: { ...OPTIONS, audioTracks: 2, subtitleTracks: 3, hdrMode: 'sdr' },
        status: 'paused'
      })
    ])
    const loaded = loadQueue()[0]
    expect(loaded.options.audioTracks).toBe(2)
    expect(loaded.options.subtitleTracks).toBe(3)
    expect(loaded.options.hdrMode).toBe('sdr')
    expect(loaded.status).toBe('paused')
  })

  it('returns nothing when the file is missing or corrupt', () => {
    expect(loadQueue()).toEqual([])

    mkdirSync(dir, { recursive: true })
    writeFileSync(queueFilePath(), '{ not json at all', 'utf8')
    expect(loadQueue()).toEqual([])

    writeFileSync(queueFilePath(), JSON.stringify({ version: 1, jobs: 'nope' }), 'utf8')
    expect(loadQueue()).toEqual([])
  })

  it('drops entries that are not usable jobs', () => {
    writeFileSync(
      queueFilePath(),
      JSON.stringify({
        version: 1,
        jobs: [
          { id: 'ok', inputPath: '/in.mkv', outputPath: '/out.mp4', options: OPTIONS },
          { id: 'no-paths' },
          { id: 'bad-options', inputPath: '/in.mkv', outputPath: '/out.mp4', options: {} },
          null
        ]
      }),
      'utf8'
    )

    const loaded = loadQueue()
    expect(loaded).toHaveLength(1)
    expect(loaded[0].id).toBe('ok')
  })

  it('fills the new option fields for queues saved by older versions', () => {
    writeFileSync(
      queueFilePath(),
      JSON.stringify({
        version: 1,
        jobs: [
          {
            id: 'old',
            inputPath: '/in.mkv',
            outputPath: '/out.mp4',
            options: {
              targetId: 'mp4-h264',
              quality: 'small',
              resolution: '720',
              hardware: 'auto',
              remux: true,
              keepSubtitles: true
            }
          }
        ]
      }),
      'utf8'
    )

    const options = loadQueue()[0].options
    expect(options.sizeTargetMb).toBeNull()
    expect(options.aspect).toBe('source')
    expect(options.presetId).toBeNull()
    expect(options.audioTracks).toBe('first')
    expect(options.subtitleTracks).toBe('all')
    expect('keepSubtitles' in options).toBe(false)
    expect(options.trimStartSec).toBeNull()
    expect(options.trimEndSec).toBeNull()
    expect(options.normalizeAudio).toBe(false)
    expect(options.rotate).toBe(0)
    expect(options.hdrMode).toBe('auto')
  })

  it('keeps the list bounded', () => {
    const many = Array.from({ length: 260 }, (_, index) => job({ id: `job-${index}` }))
    saveQueue(many)

    const loaded = loadQueue()
    expect(loaded).toHaveLength(200)
    // The newest entries are the ones kept.
    expect(loaded[loaded.length - 1].id).toBe('job-259')
  })

  it('writes atomically and removes the file on request', () => {
    saveQueue([job()])
    expect(JSON.parse(readFileSync(queueFilePath(), 'utf8')).version).toBe(1)

    clearQueueFile()
    expect(loadQueue()).toEqual([])
  })
})

describe('resolveRestoredState', () => {
  it('marks a job that was running as interrupted so it can be retried', () => {
    expect(resolveRestoredState(stored({ status: 'running' }), true)).toEqual({
      status: 'failed',
      error: 'interrupted'
    })
  })

  it('marks a paused job as interrupted because its encoder is gone', () => {
    expect(resolveRestoredState(stored({ status: 'paused' }), true)).toEqual({
      status: 'failed',
      error: 'interrupted'
    })
  })

  it('reports a waiting job whose source file is gone', () => {
    expect(resolveRestoredState(stored({ status: 'queued' }), false)).toEqual({
      status: 'failed',
      error: 'input-missing'
    })
  })

  it('keeps waiting, finished and cancelled jobs as they were', () => {
    expect(resolveRestoredState(stored({ status: 'queued' }), true).status).toBe('queued')
    expect(resolveRestoredState(stored({ status: 'done' }), true).status).toBe('done')
    expect(resolveRestoredState(stored({ status: 'canceled' }), false).status).toBe('canceled')
  })

  it('keeps the recorded error of a failed job', () => {
    expect(
      resolveRestoredState(stored({ status: 'failed', error: 'verify-failed' }), true)
    ).toEqual({
      status: 'failed',
      error: 'verify-failed'
    })
  })
})
