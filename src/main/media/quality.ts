import { execFile } from 'child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { promisify } from 'util'
import type { MediaInfo, QualityReport } from '../../shared/types'
import { getEngine } from '../ffmpeg/engine'
import { listJobs } from '../ffmpeg/jobs'
import { probeFile } from '../ffmpeg/probe'

const run = promisify(execFile)

// Quality comparison between the source and the converted file. VMAF is the
// meaningful metric; SSIM and PSNR are the fallbacks when libvmaf cannot load.

const SAMPLE_SECONDS = 30
const VMAF_JSON = /"vmaf"\s*:\s*{[^}]*?"mean"\s*:\s*([\d.]+)/s
const SSIM_ALL = /All:\s*([\d.]+)/
const PSNR_AVERAGE = /average:\s*([\d.]+)/

function parse(value: string): number | null {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function buildFilters(reference: MediaInfo, distorted: MediaInfo): string {
  const width = distorted.video?.width ?? reference.video?.width ?? 0
  const height = distorted.video?.height ?? reference.video?.height ?? 0
  // The reference is scaled when the conversion changed the resolution: the metrics
  // require identical dimensions.
  return `[0:v]setpts=PTS-STARTPTS[d];[1:v]scale=${width}:${height},setpts=PTS-STARTPTS[r];[d][r]`
}

async function attempt(
  ffmpegPath: string,
  input: string,
  output: string,
  start: number,
  seconds: number,
  base: string,
  metric: 'vmaf' | 'ssim' | 'psnr'
): Promise<number | null> {
  const logDir = mkdtempSync(path.join(tmpdir(), 'transcodify-quality-'))
  const logFile = path.join(logDir, 'vmaf.json')
  const filter =
    metric === 'vmaf'
      ? `${base}libvmaf=log_fmt=json:log_path=${logFile}:n_threads=4`
      : `${base}${metric}`
  const args = [
    '-hide_banner',
    '-nostdin',
    '-loglevel',
    'info',
    '-ss',
    start.toFixed(2),
    '-t',
    seconds.toFixed(2),
    '-i',
    output,
    '-ss',
    start.toFixed(2),
    '-t',
    seconds.toFixed(2),
    '-i',
    input,
    '-lavfi',
    filter,
    '-f',
    'null',
    '-'
  ]

  try {
    const { stderr } = await run(ffmpegPath, args, { timeout: 300000, maxBuffer: 16 * 1024 * 1024 })
    if (metric === 'vmaf') {
      if (!existsSync(logFile)) return null
      const match = VMAF_JSON.exec(readFileSync(logFile, 'utf8'))
      return match ? parse(match[1]) : null
    }
    const match = metric === 'ssim' ? SSIM_ALL.exec(stderr) : PSNR_AVERAGE.exec(stderr)
    return match ? parse(match[1]) : null
  } catch {
    return null
  } finally {
    rmSync(logDir, { recursive: true, force: true })
  }
}

/** Compare the converted file with its source and report VMAF/SSIM/PSNR. */
export async function measureQuality(jobId: string): Promise<QualityReport> {
  const job = listJobs().find((item) => item.id === jobId)
  const empty: QualityReport = {
    vmaf: null,
    ssim: null,
    psnr: null,
    seconds: 0,
    detail: '',
    error: null
  }
  if (!job) return { ...empty, error: 'job-not-found' }
  if (!existsSync(job.inputPath) || !existsSync(job.outputPath)) {
    return { ...empty, error: 'missing' }
  }

  const engine = await getEngine()
  if (!engine.available) return { ...empty, error: 'engine-missing' }

  let source: MediaInfo
  let converted: MediaInfo
  try {
    source = await probeFile(engine.ffprobePath, job.inputPath)
    converted = await probeFile(engine.ffprobePath, job.outputPath)
  } catch {
    return { ...empty, error: 'probe-failed' }
  }

  if (!source.video || !converted.video) return { ...empty, error: 'no-video' }
  if (
    source.video.codec === converted.video.codec &&
    job.remuxPossible &&
    job.command.includes('-c copy')
  ) {
    return { ...empty, error: 'lossless-copy' }
  }

  const duration = Math.min(source.durationSec, converted.durationSec)
  if (!(duration > 1)) return { ...empty, error: 'too-short' }

  const seconds = Math.min(SAMPLE_SECONDS, duration - 1)
  const start = Math.max(0, Math.min(duration * 0.1, duration - seconds))
  const base = buildFilters(source, converted)
  const detail = `${source.video.width}x${source.video.height} ${source.video.codec} -> ${converted.video.width}x${converted.video.height} ${converted.video.codec}`

  const report: QualityReport = { ...empty, seconds, detail, error: null }

  report.vmaf = await attempt(
    engine.ffmpegPath,
    job.inputPath,
    job.outputPath,
    start,
    seconds,
    base,
    'vmaf'
  )
  if (report.vmaf === null) {
    report.ssim = await attempt(
      engine.ffmpegPath,
      job.inputPath,
      job.outputPath,
      start,
      seconds,
      base,
      'ssim'
    )
  }
  if (report.vmaf === null && report.ssim === null) {
    report.psnr = await attempt(
      engine.ffmpegPath,
      job.inputPath,
      job.outputPath,
      start,
      seconds,
      base,
      'psnr'
    )
  }
  if (report.vmaf === null && report.ssim === null && report.psnr === null) {
    report.error = 'measure-failed'
  }
  return report
}
