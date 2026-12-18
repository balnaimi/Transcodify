import { execFile } from 'child_process'
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'fs'
import path from 'path'
import { promisify } from 'util'
import { app, shell } from 'electron'
import type { MediaInfo, MediaSide, MediaSourceInfo, PreviewClipResult } from '../../shared/types'
import { getEngine } from '../ffmpeg/engine'
import { listJobs } from '../ffmpeg/jobs'
import { probeFile } from '../ffmpeg/probe'
import { encodeMediaUrl, previewSupport } from './format'
import { allowMediaPath } from './protocol'

const run = promisify(execFile)

// Resolving the two sides of a job for the built-in player, plus short preview
// clips for formats Chromium cannot decode (MKV, AVI, AC-3, ProRes...).

const CLIP_SECONDS = 10
const probeCache = new Map<string, { stamp: string; media: MediaInfo }>()

function clipDir(): string {
  return path.join(app.getPath('userData'), 'previews')
}

function stampOf(filePath: string): string {
  try {
    const stat = statSync(filePath)
    return `${stat.size}:${stat.mtimeMs}`
  } catch {
    return 'missing'
  }
}

async function probeCached(filePath: string): Promise<MediaInfo | null> {
  if (!existsSync(filePath)) return null
  const stamp = stampOf(filePath)
  const cached = probeCache.get(filePath)
  if (cached && cached.stamp === stamp) return cached.media
  const engine = await getEngine()
  if (!engine.available || !engine.ffprobePath) return null
  try {
    const media = await probeFile(engine.ffprobePath, filePath)
    probeCache.set(filePath, { stamp, media })
    return media
  } catch {
    return null
  }
}

function resolveSide(
  jobId: string,
  side: MediaSide
): { filePath: string; kind: 'input' | 'output' } | null {
  const job = listJobs().find((item) => item.id === jobId)
  if (!job) return null
  return { filePath: side === 'input' ? job.inputPath : job.outputPath, kind: side }
}

/** Everything the player needs to know about one side of a job. */
export async function describeSource(jobId: string, side: MediaSide): Promise<MediaSourceInfo> {
  const job = listJobs().find((item) => item.id === jobId)
  const resolved = resolveSide(jobId, side)
  if (!job || !resolved) throw new Error('job-not-found')

  const { filePath } = resolved
  const exists = existsSync(filePath)
  const media = await probeCached(filePath)
  const support = previewSupport(media)

  return {
    side,
    path: filePath,
    name: filePath.split(/[\\/]/).pop() ?? filePath,
    exists,
    url: exists ? encodeMediaUrl(filePath) : null,
    playable: exists && support.playable,
    reason: exists ? support.reason : 'missing',
    hasVideo: media?.video != null,
    durationSec: media?.durationSec ?? 0,
    sizeBytes: exists ? statSync(filePath).size : 0
  }
}

/** Transcode a short clip so any format can be previewed inside the app. */
export async function createPreviewClip(
  jobId: string,
  side: MediaSide,
  positionSec: number
): Promise<PreviewClipResult> {
  const resolved = resolveSide(jobId, side)
  if (!resolved || !existsSync(resolved.filePath)) throw new Error('missing')
  const engine = await getEngine()
  if (!engine.available) throw new Error('engine-missing')

  const media = await probeCached(resolved.filePath)
  const start = Math.max(0, Number.isFinite(positionSec) ? positionSec : 0)
  // A couple of seconds before the requested point so playback does not begin mid-sentence.
  const seek = Math.max(0, start - 2)

  mkdirSync(clipDir(), { recursive: true })
  const base = `clip-${side}-${Date.now()}`
  const output = path.join(clipDir(), media?.video ? `${base}.mp4` : `${base}.m4a`)

  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-y',
    '-ss',
    seek.toFixed(2),
    '-i',
    resolved.filePath,
    '-t',
    String(CLIP_SECONDS)
  ]
  if (media?.video) {
    args.push(
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '30',
      '-pix_fmt',
      'yuv420p',
      '-vf',
      'scale=trunc(iw/2)*2:trunc(ih/2)*2'
    )
  } else {
    args.push('-vn')
  }
  args.push(
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    '-f',
    media?.video ? 'mp4' : 'ipod',
    output
  )

  await run(engine.ffmpegPath, args, { timeout: 120000, maxBuffer: 4 * 1024 * 1024 })
  if (!existsSync(output)) throw new Error('clip-failed')

  allowMediaPath(output)
  return { url: encodeMediaUrl(output), path: output, seconds: CLIP_SECONDS }
}

/** Open one side in the system player. */
export async function openExternally(jobId: string, side: MediaSide): Promise<void> {
  const resolved = resolveSide(jobId, side)
  if (!resolved || !existsSync(resolved.filePath)) throw new Error('missing')
  await shell.openPath(resolved.filePath)
}

/** Drop preview clips older than an hour (called once at startup). */
export function prunePreviewClips(): void {
  const dir = clipDir()
  if (!existsSync(dir)) return
  const cutoff = Date.now() - 60 * 60 * 1000
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    try {
      if (statSync(full).mtimeMs < cutoff) rmSync(full, { force: true })
    } catch {
      // Ignore files that disappear while pruning.
    }
  }
}
