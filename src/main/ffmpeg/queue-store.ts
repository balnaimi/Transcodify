import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'fs'
import path from 'path'
import type {
  AudioTracksMode,
  ConvertOptions,
  JobInfo,
  JobStatus,
  MediaInfo,
  SubtitleTracksMode
} from '../../shared/types'
import { isTrackIndex } from '../../shared/media'
import { getDataDir } from '../paths'

// The queue survives restarts: waiting jobs are restored so a long batch can be
// paused by closing the app, and finished jobs stay visible as a short history.

const FILE_NAME = 'queue.json'
const VERSION = 1
const MAX_JOBS = 200

export interface PersistedJob {
  id: string
  inputPath: string
  inputName: string
  inputSizeBytes: number
  outputPath: string
  outputName: string
  media: MediaInfo | null
  kind: JobInfo['kind']
  options: ConvertOptions
  remuxPossible: boolean
  status: JobStatus
  error: string | null
  createdAt: number
  finishedAt: number | null
}

interface PersistedQueue {
  version: number
  savedAt: number
  jobs: PersistedJob[]
}

export function queueFilePath(): string {
  return path.join(getDataDir(), FILE_NAME)
}

function isString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isOptions(value: unknown): value is ConvertOptions {
  const input = value as ConvertOptions | null
  return (
    !!input &&
    isString(input.targetId) &&
    typeof input.quality === 'string' &&
    typeof input.resolution === 'string' &&
    typeof input.hardware === 'string' &&
    typeof input.remux === 'boolean'
  )
}

function asAudioTracks(value: unknown): AudioTracksMode {
  if (value === 'all') return 'all'
  return isTrackIndex(value) ? value : 'first'
}

/** Migrate the boolean keepSubtitles field used through version 1.2. */
function asSubtitleTracks(value: unknown, legacyKeep: unknown): SubtitleTracksMode {
  if (value === 'all' || value === 'none') return value
  if (isTrackIndex(value)) return value
  return legacyKeep === true ? 'all' : 'none'
}

function asJob(value: unknown): PersistedJob | null {
  const input = value as Partial<PersistedJob> | null
  if (!input) return null
  if (!isString(input.id) || !isString(input.inputPath) || !isString(input.outputPath)) return null
  if (!isOptions(input.options)) return null
  const legacy = input.options as ConvertOptions & {
    keepSubtitles?: unknown
    subtitleTracks?: unknown
  }
  return {
    id: input.id,
    inputPath: input.inputPath,
    inputName: isString(input.inputName) ? input.inputName : path.basename(input.inputPath),
    inputSizeBytes: Number(input.inputSizeBytes) || 0,
    outputPath: input.outputPath,
    outputName: isString(input.outputName) ? input.outputName : path.basename(input.outputPath),
    media: (input.media as MediaInfo | null) ?? null,
    kind: input.kind ?? 'unknown',
    options: {
      targetId: input.options.targetId,
      quality: input.options.quality,
      resolution: input.options.resolution,
      hardware: input.options.hardware,
      remux: input.options.remux,
      sizeTargetMb:
        typeof input.options.sizeTargetMb === 'number' ? input.options.sizeTargetMb : null,
      aspect: input.options.aspect === 'vertical' ? 'vertical' : 'source',
      presetId: typeof input.options.presetId === 'string' ? input.options.presetId : null,
      audioTracks: asAudioTracks(input.options.audioTracks),
      subtitleTracks: asSubtitleTracks(legacy.subtitleTracks, legacy.keepSubtitles),
      trimStartSec:
        typeof input.options.trimStartSec === 'number' &&
        Number.isFinite(input.options.trimStartSec) &&
        input.options.trimStartSec >= 0
          ? input.options.trimStartSec
          : null,
      trimEndSec:
        typeof input.options.trimEndSec === 'number' &&
        Number.isFinite(input.options.trimEndSec) &&
        input.options.trimEndSec >= 0
          ? input.options.trimEndSec
          : null,
      normalizeAudio: input.options.normalizeAudio === true,
      rotate:
        input.options.rotate === 90 || input.options.rotate === 180 || input.options.rotate === 270
          ? input.options.rotate
          : 0,
      hdrMode: input.options.hdrMode === 'sdr' ? 'sdr' : 'auto'
    },
    remuxPossible: input.remuxPossible === true,
    status: (input.status ?? 'queued') as JobStatus,
    error: typeof input.error === 'string' ? input.error : null,
    createdAt: Number(input.createdAt) || Date.now(),
    finishedAt: typeof input.finishedAt === 'number' ? input.finishedAt : null
  }
}

/**
 * Status a stored entry comes back as. A job that was running is not resumed on its
 * own (the user starts the queue explicitly), and a job whose source disappeared is
 * reported instead of failing later inside the engine.
 */
export function resolveRestoredState(
  entry: PersistedJob,
  inputExists: boolean
): { status: JobStatus; error: string | null } {
  if (entry.status === 'running' || entry.status === 'paused') {
    return { status: 'failed', error: 'interrupted' }
  }
  if (entry.status === 'queued' && !inputExists) return { status: 'failed', error: 'input-missing' }
  return { status: entry.status, error: entry.error }
}

/** Write the queue to disk atomically; failures are never fatal. */
export function saveQueue(jobs: JobInfo[]): void {
  try {
    const payload: PersistedQueue = {
      version: VERSION,
      savedAt: Date.now(),
      jobs: jobs.slice(-MAX_JOBS).map((job) => ({
        id: job.id,
        inputPath: job.inputPath,
        inputName: job.inputName,
        inputSizeBytes: job.inputSizeBytes,
        outputPath: job.outputPath,
        outputName: job.outputName,
        media: job.media,
        kind: job.kind,
        options: job.options,
        remuxPossible: job.remuxPossible,
        status: job.status,
        error: job.error,
        createdAt: job.createdAt,
        finishedAt: job.finishedAt
      }))
    }
    mkdirSync(getDataDir(), { recursive: true })
    const target = queueFilePath()
    const temporary = `${target}.tmp`
    writeFileSync(temporary, JSON.stringify(payload), 'utf8')
    renameSync(temporary, target)
  } catch {
    // Persisting is best effort: a failed write must not break a conversion.
  }
}

/** Read the queue back; returns an empty list when there is nothing usable. */
export function loadQueue(): PersistedJob[] {
  try {
    const file = queueFilePath()
    if (!existsSync(file)) return []
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<PersistedQueue>
    if (!parsed || !Array.isArray(parsed.jobs)) return []
    return parsed.jobs
      .map(asJob)
      .filter((job): job is PersistedJob => job !== null)
      .slice(-MAX_JOBS)
  } catch {
    return []
  }
}

export function clearQueueFile(): void {
  try {
    unlinkSync(queueFilePath())
  } catch {
    // Nothing to remove.
  }
}
