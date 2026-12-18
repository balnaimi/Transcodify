import { execFile } from 'child_process'
import { existsSync, mkdtempSync, rmSync, statSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { performance } from 'perf_hooks'
import type {
  ConvertOptions,
  EngineInfo,
  JobEstimate,
  MediaInfo,
  OutputTarget
} from '../../shared/types'
import { effectiveDuration, normalizeConvertOptions, trimWindow } from '../../shared/media'
import { canRemux } from './catalog'
import { buildPlan, type Plan } from './plan'
import { pickErrorMessage } from './parse'

/** Five seconds is long enough to average container overhead without delaying the UI. */
export const ESTIMATE_SAMPLE_SECONDS = 5

export interface EstimateRequest {
  inputPath: string
  media: MediaInfo | null
  target: OutputTarget
  options: ConvertOptions
  engine: EngineInfo
}

export interface SampleWindow {
  startSec: number
  durationSec: number
}

export interface SamplePlan {
  plan: Plan
  sample: SampleWindow
  totalSec: number
  /** Exact budget for target-size jobs, null for quality/remux estimates. */
  targetSizeBytes: number | null
}

function failed(error: string): JobEstimate {
  return { sizeBytes: null, seconds: null, sampleSeconds: 0, error }
}

/** Pick a representative segment inside the (possibly trimmed) output timeline. */
export function sampleWindow(
  totalSec: number,
  baseStartSec: number,
  limitSec = ESTIMATE_SAMPLE_SECONDS
): SampleWindow {
  const total = Number.isFinite(totalSec) && totalSec > 0 ? totalSec : 0
  const base = Number.isFinite(baseStartSec) && baseStartSec > 0 ? baseStartSec : 0
  if (total === 0) return { startSec: base, durationSec: 0 }
  const durationSec = Math.min(limitSec, total)
  const slack = Math.max(0, total - durationSec)
  const offset = Math.min(slack, total * 0.1)
  return { startSec: base + offset, durationSec }
}

/** Build the sample encode plan; the caller owns the temporary output path. */
export function buildSamplePlan(
  req: EstimateRequest,
  outputPath: string
): SamplePlan | { error: string } {
  const { media, target, engine } = req
  if (!media) return { error: 'no-media' }

  const remux = req.options.remux && canRemux(target, media)
  const options = normalizeConvertOptions({ ...req.options, remux }, target)
  const totalSec = effectiveDuration(media.durationSec, options)
  if (!(totalSec > 0)) return { error: 'no-duration' }

  const trim = trimWindow(media.durationSec, options)
  const sample = sampleWindow(totalSec, trim.applied ? trim.startSec : 0)
  if (!(sample.durationSec > 0)) return { error: 'no-duration' }

  const targetSizeMode =
    target.group === 'video' &&
    !target.lossless &&
    !options.remux &&
    options.sizeTargetMb != null &&
    options.sizeTargetMb > 0
  const targetSizeBytes =
    targetSizeMode && options.sizeTargetMb != null
      ? Math.round(options.sizeTargetMb * 1024 * 1024)
      : null

  const sampleOptions: ConvertOptions = {
    ...options,
    trimStartSec: sample.startSec,
    trimEndSec: sample.startSec + sample.durationSec,
    sizeTargetMb:
      targetSizeMode && options.sizeTargetMb != null
        ? options.sizeTargetMb * (sample.durationSec / totalSec)
        : options.sizeTargetMb
  }
  const plan = buildPlan({
    inputPath: req.inputPath,
    outputPath,
    media,
    target,
    options: sampleOptions,
    engine
  })
  return { plan, sample, totalSec, targetSizeBytes }
}

function runFfmpeg(binary: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      binary,
      args,
      { timeout: 300000, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
      (error, _stdout, stderr) => {
        if (error) reject(new Error(pickErrorMessage(String(stderr), error.message)))
        else resolve()
      }
    )
  })
}

/**
 * Encode a representative sample with the real plan and scale its byte size and
 * wall-clock time to the effective output duration. This is deliberately an
 * estimate: the UI labels it as approximate.
 */
export async function estimateOutput(req: EstimateRequest): Promise<JobEstimate> {
  if (!existsSync(req.inputPath)) return failed('input-missing')
  if (!req.engine.available) return failed('engine-missing')

  const dir = mkdtempSync(path.join(tmpdir(), 'transcodify-estimate-'))
  try {
    const outputPath = path.join(dir, `sample.${req.target.extension}`)
    const built = buildSamplePlan(req, outputPath)
    if ('error' in built) return failed(built.error)

    const startedAt = performance.now()
    if (built.plan.prePassArgs) await runFfmpeg(req.engine.ffmpegPath, built.plan.prePassArgs)
    await runFfmpeg(req.engine.ffmpegPath, built.plan.args)
    const elapsedSeconds = (performance.now() - startedAt) / 1000

    if (!existsSync(outputPath)) return failed('sample-failed')
    const sampleBytes = statSync(outputPath).size
    const scale = built.totalSec / built.sample.durationSec
    return {
      sizeBytes: built.targetSizeBytes ?? Math.max(0, Math.round(sampleBytes * scale)),
      seconds: elapsedSeconds > 0 ? elapsedSeconds * scale : null,
      sampleSeconds: built.sample.durationSec,
      error: null
    }
  } catch {
    return failed('sample-failed')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
