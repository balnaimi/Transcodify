import { spawn, type ChildProcess } from 'child_process'
import { randomUUID } from 'crypto'
import { existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'fs'
import path from 'path'
import { getDataDir } from '../paths'
import { clearQueueFile, loadQueue, resolveRestoredState, saveQueue } from './queue-store'
import { powerSaveBlocker, shell } from 'electron'
import type {
  AddJobsRequest,
  AddJobsResult,
  ConvertOptions,
  JobInfo,
  JobProgress,
  OutputTarget,
  QueueSnapshot
} from '../../shared/types'
import {
  effectiveDuration,
  hasAudioStream,
  hasVideoStream,
  jobKind,
  normalizeConvertOptions
} from '../../shared/media'
import { loadSettings } from '../store'
import { canRemux, findTarget } from './catalog'
import { getEngine, getEngineWithHardware } from './engine'
import { computePercent, estimateEta, parseProgressChunk, pickErrorMessage } from './parse'
import { buildPlan, formatCommand, resolveOutputPath } from './plan'
import { probeDuration, probeFile } from './probe'
import { notifyQueueFinished } from '../notifications'

// Job queue. Files are probed and added as `queued`; nothing runs until the user
// starts the queue. Progress is streamed from `-progress pipe:1` and a stderr tail
// is kept for error reporting.

const LOG_TAIL_LINES = 40
const EMIT_THROTTLE_MS = 200

interface Runtime {
  child: ChildProcess | null
  canceled: boolean
  paused: boolean
  stderr: string[]
  stdoutBuffer: string
  /** True once the encoder that writes the real output file has been started. */
  spawned: boolean
  /** Identity of the output file before the encoder ran (size, mtime, inode). */
  outputStamp: string
}

const activePids = new Set<number>()
const jobs = new Map<string, JobInfo>()
const runtimes = new Map<string, Runtime>()
let listener: ((snapshot: QueueSnapshot) => void) | null = null
let running = 0
let started = false
let emitTimer: ReturnType<typeof setTimeout> | null = null
let batchStartedAt: number | null = null
let shuttingDown = false
let powerBlockerId: number | null = null

/**
 * A hard crash of the app (SIGKILL, power loss) leaves the encoder running: it is a
 * separate process and would keep burning CPU. Active encoder PIDs are recorded in
 * the data directory so the next start can shut the leftovers down.
 */
function runningFilePath(): string {
  return path.join(getDataDir(), 'running.json')
}

function rememberRunningPids(): void {
  try {
    mkdirSync(getDataDir(), { recursive: true })
    writeFileSync(runningFilePath(), JSON.stringify([...activePids]), 'utf8')
  } catch {
    // Tracking is best effort: never break a conversion because of it.
  }
}

/** Kill encoders left over from a previous session (called once at startup). */
export function cleanupOrphanedEncoders(): number {
  let killed = 0
  try {
    if (!existsSync(runningFilePath())) return 0
    const pids = JSON.parse(readFileSync(runningFilePath(), 'utf8')) as unknown
    if (Array.isArray(pids)) {
      for (const value of pids) {
        const pid = Number(value)
        if (!Number.isInteger(pid) || pid <= 1) continue
        try {
          // Only signal processes that really are an ffmpeg of ours.
          const comm = readFileSync(`/proc/${pid}/comm`, 'utf8').trim()
          if (comm !== 'ffmpeg' && comm !== 'ffprobe') continue
          // A paused child ignores SIGTERM until it is continued.
          process.kill(pid, 'SIGCONT')
          process.kill(pid, 'SIGTERM')
          killed++
        } catch {
          // The process is gone, or /proc is unavailable: nothing to do.
        }
      }
    }
  } catch {
    // A corrupt tracking file is not worth failing the start over.
  }
  try {
    unlinkSync(runningFilePath())
  } catch {
    // Ignore.
  }
  return killed
}

function emptyProgress(): JobProgress {
  return { percent: 0, speed: null, fps: null, outTimeSec: 0, totalSizeBytes: 0, etaSec: null }
}

export function setJobsListener(fn: ((snapshot: QueueSnapshot) => void) | null): void {
  listener = fn
}

export function listJobs(): JobInfo[] {
  return [...jobs.values()]
}

export function queueSnapshot(): QueueSnapshot {
  return { started, jobs: listJobs() }
}

let persistTimer: NodeJS.Timeout | null = null

/** Queue changes are written to disk at most about once per second. */
function schedulePersist(): void {
  if (persistTimer) return
  persistTimer = setTimeout(() => {
    persistTimer = null
    saveQueue(listJobs())
  }, 900)
  persistTimer.unref?.()
}

function emitNow(): void {
  schedulePersist()
  if (listener) listener(queueSnapshot())
}

function emit(): void {
  if (emitTimer) return
  emitTimer = setTimeout(() => {
    emitTimer = null
    emitNow()
  }, EMIT_THROTTLE_MS)
}

/** Keep the machine awake only while work can actually make progress. */
function syncPowerBlocker(): void {
  const runningNow = listJobs().some((job) => job.status === 'running')
  const scheduling = started && listJobs().some((job) => job.status === 'queued')
  const want = !shuttingDown && (runningNow || scheduling)
  if (want && powerBlockerId === null) {
    powerBlockerId = powerSaveBlocker.start('prevent-app-suspension')
  } else if (!want && powerBlockerId !== null) {
    powerSaveBlocker.stop(powerBlockerId)
    powerBlockerId = null
  }
}

/**
 * Mark a queue run idle once the last queued/running job has settled, then send
 * one notification that summarizes the files completed since Start was pressed.
 */
function settleQueueIfIdle(): void {
  if (running > 0 || !queueIsEmpty()) {
    syncPowerBlocker()
    return
  }
  started = false
  const since = batchStartedAt
  batchStartedAt = null
  syncPowerBlocker()
  if (shuttingDown || since === null) return
  let done = 0
  let failed = 0
  for (const job of jobs.values()) {
    if (job.finishedAt === null || job.finishedAt < since) continue
    if (job.status === 'done') done++
    else if (job.status === 'failed') failed++
  }
  if (done + failed > 0) void notifyQueueFinished(done, failed).catch(() => undefined)
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function baseName(filePath: string): string {
  return filePath.split(/[\\/]/).pop() ?? filePath
}

/** Apply target limitations and file-kind restrictions to a job's options. */
function compatibleOptions(
  raw: ConvertOptions,
  target: OutputTarget,
  kind: JobInfo['kind']
): ConvertOptions {
  const options = normalizeConvertOptions(raw, target)
  if (!hasAudioStream(kind)) {
    options.audioTracks = 'first'
    options.normalizeAudio = false
  }
  if (!hasVideoStream(kind)) {
    options.subtitleTracks = 'none'
    options.rotate = 0
    options.hdrMode = 'auto'
  }
  return options
}

/**
 * Collision check that also counts the paths already reserved by other waiting jobs.
 * Without it two jobs from the same source resolve to the same output file and the
 * second one silently overwrites the first.
 */
function pathTaken(excludeJobId?: string): (candidate: string) => boolean {
  const reserved = new Set(
    listJobs()
      .filter((job) => job.id !== excludeJobId)
      .map((job) => job.outputPath)
  )
  return (candidate: string) => existsSync(candidate) || reserved.has(candidate)
}

/** Destination folder from the settings: only 'fixed' forces a directory. */
function configuredDir(settings: { outputMode: string; outputDir: string | null }): string | null {
  return settings.outputMode === 'fixed' && settings.outputDir ? settings.outputDir : null
}

/** Probe the inputs and queue them. Never starts the conversion by itself. */
export async function addJobs(req: AddJobsRequest): Promise<AddJobsResult> {
  const engine = await getEngine()
  if (!engine.available) throw new Error('engine-missing')

  const settings = await loadSettings()
  const added: JobInfo[] = []
  const failed: Array<{ path: string; error: string }> = []

  for (const item of req.items) {
    try {
      const file = item.path
      if (!existsSync(file)) throw new Error('input-missing')
      const target = findTarget(engine, item.options.targetId)
      if (!target) throw new Error('target-unavailable')

      const size = statSync(file).size
      const media = await probeFile(engine.ffprobePath, file)
      if (target.group === 'audio' && !media.audio) throw new Error('audio-missing')
      if (target.group === 'video' && !media.video) throw new Error('video-missing')
      const kind = jobKind(media)
      const options = compatibleOptions(item.options, target, kind)

      const resolved = resolveOutputPath({
        inputPath: file,
        template: settings.namingTemplate,
        targetId: target.id,
        extension: target.extension,
        outputDir: configuredDir(settings),
        collision: settings.collision,
        exists: pathTaken()
      })
      if (resolved.skip) throw new Error('skipped')

      const job: JobInfo = {
        id: randomUUID(),
        inputPath: file,
        inputName: media.name,
        inputSizeBytes: size,
        outputPath: resolved.path,
        outputName: baseName(resolved.path),
        media,
        kind,
        options,
        remuxPossible: canRemux(target, media),
        status: 'queued',
        progress: emptyProgress(),
        command: '',
        log: '',
        error: null,
        createdAt: Date.now(),
        startedAt: null,
        finishedAt: null
      }
      jobs.set(job.id, job)
      added.push(job)
    } catch (err) {
      failed.push({ path: item.path, error: message(err) })
    }
  }

  emitNow()
  return { jobs: added, failed }
}

/** Start processing queued jobs, optionally into a directory chosen right now. */
export function startQueue(directory?: string | null): void {
  void startQueueAsync(directory ?? null)
}

let starting = false

/**
 * Starting waits for the hardware report only when it is actually needed: the
 * probes spawn several ffmpeg processes, so the app boots without them and pays
 * the cost at most once, when the first hardware-accelerated batch starts.
 */
async function startQueueAsync(directory: string | null): Promise<void> {
  if (starting || started) return
  starting = true
  try {
    if (directory) await relocateQueuedJobs(directory)
    const settings = await loadSettings()
    const engine = await getEngine()
    const wantsHardware =
      settings.hardware !== 'cpu' &&
      engine.available &&
      engine.hardware.detectedAt === 0 &&
      listJobs().some((job) => job.status === 'queued' && job.options.hardware === 'auto')

    if (wantsHardware) await getEngineWithHardware(false)

    batchStartedAt = Date.now()
    started = true
    syncPowerBlocker()
    emitNow()
    void pump()
  } finally {
    starting = false
  }
}

/** Stop scheduling new jobs; the ones already running finish normally. */
export function pauseQueue(): void {
  started = false
  syncPowerBlocker()
  emitNow()
}

function queueIsEmpty(): boolean {
  return !listJobs().some((job) => job.status === 'queued')
}

/** Run queued jobs up to the configured concurrency (only while started). */
async function pump(): Promise<void> {
  if (!started) return
  const settings = await loadSettings()
  if (!started) return
  const limit = Math.max(1, Math.min(8, settings.concurrency))

  while (running < limit) {
    const next = listJobs().find((job) => job.status === 'queued')
    if (!next) break
    next.status = 'running'
    next.startedAt = Date.now()
    next.error = null
    running++
    syncPowerBlocker()
    emitNow()
    void runJob(next)
      .catch(() => undefined)
      .finally(() => {
        running--
        // Back to idle once the queue drains, so newly added files wait for Start.
        settleQueueIfIdle()
        emitNow()
        void pump()
      })
  }
}

function applyTick(
  job: JobInfo,
  tick: ReturnType<typeof parseProgressChunk>,
  durationSec: number,
  range: { from: number; to: number } = { from: 0, to: 100 }
): void {
  const progress: JobProgress = { ...job.progress }
  if (tick.outTimeSec !== null) {
    const share = computePercent(durationSec, tick.outTimeSec)
    progress.outTimeSec = tick.outTimeSec
    progress.percent = range.from + (share * (range.to - range.from)) / 100
    progress.etaSec = estimateEta(durationSec, tick.outTimeSec, tick.speed ?? progress.speed)
  }
  if (tick.speed !== null) progress.speed = tick.speed
  if (tick.fps !== null) progress.fps = tick.fps
  if (tick.totalSizeBytes !== null) progress.totalSizeBytes = tick.totalSizeBytes
  job.progress = progress
  emit()
}

function spawnJob(
  job: JobInfo,
  binary: string,
  args: string[],
  runtime: Runtime,
  durationSec: number,
  range: { from: number; to: number } = { from: 0, to: 100 },
  writesOutput = false
): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { windowsHide: true })
    runtime.child = child
    if (child.pid !== undefined) {
      activePids.add(child.pid)
      rememberRunningPids()
    }
    // ffmpeg truncates the target as soon as it opens it, so from this point on the
    // output file belongs to this job and may be removed if the run fails.
    if (writesOutput) runtime.spawned = true

    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => {
      runtime.stdoutBuffer += chunk
      const lines = runtime.stdoutBuffer.split('\n')
      runtime.stdoutBuffer = lines.pop() ?? ''
      if (lines.length === 0) return
      applyTick(job, parseProgressChunk(lines.join('\n')), durationSec, range)
    })

    child.stderr?.setEncoding('utf8')
    child.stderr?.on('data', (chunk: string) => {
      const lines = chunk.split('\n').filter((l) => l.trim().length > 0)
      runtime.stderr.push(...lines)
      if (runtime.stderr.length > 400) runtime.stderr.splice(0, runtime.stderr.length - 400)
      job.log = runtime.stderr.slice(-LOG_TAIL_LINES).join('\n')
      emit()
    })

    child.on('error', reject)
    child.on('close', (code) => {
      if (child.pid !== undefined) {
        activePids.delete(child.pid)
        rememberRunningPids()
      }
      resolve(code ?? 0)
    })
  })
}

/** Identity of a file, used to tell "we wrote it" from "the user already had it". */
function fileStamp(filePath: string): string {
  try {
    const stat = statSync(filePath)
    return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}`
  } catch {
    return 'absent'
  }
}

function cleanupOutput(job: JobInfo, runtime: Runtime): void {
  if (!runtime.spawned) return
  if (!(runtime.canceled || job.status === 'failed')) return
  if (job.outputPath === job.inputPath) return

  const after = fileStamp(job.outputPath)
  // Nothing there, or the file is exactly as it was before the encoder ran: with the
  // "overwrite" policy that may be a file the user already had, and a failure before
  // ffmpeg opened the output (bad input, missing encoder) must not delete it.
  if (after === 'absent' || after === runtime.outputStamp) return

  try {
    unlinkSync(job.outputPath)
  } catch {
    // Leave the partial file behind rather than failing the job again.
  }
}

async function runJob(job: JobInfo): Promise<void> {
  const runtime: Runtime = {
    child: null,
    canceled: false,
    paused: false,
    stderr: [],
    stdoutBuffer: '',
    spawned: false,
    outputStamp: 'absent'
  }
  runtimes.set(job.id, runtime)

  try {
    const engine = await getEngine()
    if (!engine.available) throw new Error('engine-missing')
    const settings = await loadSettings()
    const target = findTarget(engine, job.options.targetId)
    if (!target) throw new Error('target-unavailable')

    const options: ConvertOptions = compatibleOptions(
      {
        ...job.options,
        remux: job.options.remux && canRemux(target, job.media)
      },
      target,
      job.kind
    )
    const plan = buildPlan({
      inputPath: job.inputPath,
      outputPath: job.outputPath,
      media: job.media,
      target,
      options,
      engine
    })
    job.command = plan.prePassArgs
      ? `${formatCommand(engine.ffmpegPath, plan.prePassArgs)} && \\\n${formatCommand(engine.ffmpegPath, plan.args)}`
      : formatCommand(engine.ffmpegPath, plan.args)
    // The configured output folder may have been removed since it was picked.
    try {
      mkdirSync(path.dirname(job.outputPath), { recursive: true })
    } catch {
      // ffmpeg reports the real reason if the directory still cannot be used.
    }
    if (plan.notes.length > 0) {
      runtime.stderr.push(...plan.notes)
      job.log = runtime.stderr.slice(-LOG_TAIL_LINES).join('\n')
    }
    emitNow()

    // A two-pass size target runs the analysis pass first; progress covers both.
    if (plan.prePassArgs) {
      const analysisCode = await spawnJob(
        job,
        engine.ffmpegPath,
        plan.prePassArgs,
        runtime,
        effectiveDuration(job.media?.durationSec ?? 0, options),
        { from: 0, to: 45 }
      )
      if (runtime.canceled) throw new Error('canceled')
      if (analysisCode !== 0) {
        throw new Error(
          pickErrorMessage(
            runtime.stderr.join('\n'),
            `analysis pass exited with code ${analysisCode}`
          )
        )
      }
    }

    runtime.outputStamp = fileStamp(job.outputPath)
    const code = await spawnJob(
      job,
      engine.ffmpegPath,
      plan.args,
      runtime,
      effectiveDuration(job.media?.durationSec ?? 0, options),
      { from: plan.prePassArgs ? 45 : 0, to: 100 },
      // This is the pass that writes the real output file.
      true
    )
    if (runtime.canceled) {
      throw new Error('canceled')
    }
    if (code !== 0) {
      throw new Error(
        pickErrorMessage(runtime.stderr.join('\n'), `ffmpeg exited with code ${code}`)
      )
    }

    const duration = await probeDuration(engine.ffprobePath, job.outputPath)
    if (!(duration > 0) || !existsSync(job.outputPath)) throw new Error('verify-failed')

    job.status = 'done'
    job.progress = { ...job.progress, percent: 100, etaSec: 0 }
    if (settings.deleteSource && job.inputPath !== job.outputPath) {
      try {
        unlinkSync(job.inputPath)
      } catch {
        job.log = `${job.log}\ncould not remove source file`
      }
    }
    if (settings.openOutputWhenDone) shell.showItemInFolder(job.outputPath)
  } catch (err) {
    const text = message(err)
    if (text === 'canceled' || runtime.canceled) {
      job.status = 'canceled'
      job.error = null
    } else {
      job.status = 'failed'
      job.error = text
    }
  } finally {
    job.finishedAt = Date.now()
    runtime.child = null
    runtimes.delete(job.id)
    cleanupOutput(job, runtime)
    for (const suffix of ['.passlog', '.passlog.mbtree']) {
      try {
        if (existsSync(job.outputPath + suffix)) unlinkSync(job.outputPath + suffix)
      } catch {
        // Not fatal: the log is only a build artefact.
      }
    }
    emitNow()
  }
}

/**
 * Change the options of queued jobs (the UI adapts them to the file kind). The
 * output path is re-resolved because the target may change the extension.
 */
export async function updateJobOptions(
  ids: string[],
  patch: Partial<ConvertOptions>
): Promise<void> {
  const engine = await getEngine()
  const settings = await loadSettings()
  let changed = false

  for (const id of ids) {
    const job = jobs.get(id)
    if (!job || job.status !== 'queued') continue
    const pending: ConvertOptions = { ...job.options, ...patch }
    const target = findTarget(engine, pending.targetId)
    if (!target) continue

    const options = compatibleOptions(pending, target, job.kind)
    job.options = options
    job.remuxPossible = canRemux(target, job.media)

    const resolve = (collision: typeof settings.collision) =>
      resolveOutputPath({
        inputPath: job.inputPath,
        template: settings.namingTemplate,
        targetId: target.id,
        extension: target.extension,
        outputDir: configuredDir(settings),
        collision,
        exists: pathTaken(job.id)
      })

    // The target may change the extension, so re-resolve the name. A "skip" hit here
    // would keep the old extension and break the encode, so fall back to a free name.
    let resolved = resolve(settings.collision)
    if (resolved.skip) resolved = resolve('rename')
    if (!resolved.skip) {
      job.outputPath = resolved.path
      job.outputName = baseName(resolved.path)
    }
    changed = true
  }

  if (changed) emitNow()
}

/**
 * Move the waiting jobs into a directory chosen by the user (the "ask on start"
 * output mode). Returns how many jobs were re-pointed.
 */
export async function relocateQueuedJobs(directory: string): Promise<number> {
  const engine = await getEngine()
  const settings = await loadSettings()
  let moved = 0
  const reserved = new Set<string>()

  for (const job of listJobs()) {
    if (job.status !== 'queued') {
      reserved.add(job.outputPath)
      continue
    }
    const target = findTarget(engine, job.options.targetId)
    if (!target) continue
    const resolved = resolveOutputPath({
      inputPath: job.inputPath,
      template: settings.namingTemplate,
      targetId: target.id,
      extension: target.extension,
      outputDir: directory,
      collision: settings.collision,
      exists: (candidate) => existsSync(candidate) || reserved.has(candidate)
    })
    if (resolved.skip) continue
    job.outputPath = resolved.path
    job.outputName = baseName(resolved.path)
    reserved.add(resolved.path)
    moved++
  }

  if (moved > 0) emitNow()
  return moved
}

/**
 * Restore the queue saved by the previous session. Waiting jobs stay waiting (nothing
 * starts on its own), a job that was running when the app closed is marked failed with
 * the `interrupted` reason so it can be retried, and finished jobs are kept as history.
 */
export function restoreQueue(): number {
  const saved = loadQueue()
  if (saved.length === 0) return 0

  for (const entry of saved) {
    const { status, error } = resolveRestoredState(entry, existsSync(entry.inputPath))

    jobs.set(entry.id, {
      id: entry.id,
      inputPath: entry.inputPath,
      inputName: entry.inputName,
      inputSizeBytes: entry.inputSizeBytes,
      outputPath: entry.outputPath,
      outputName: entry.outputName,
      media: entry.media,
      kind: entry.kind,
      options: entry.options,
      remuxPossible: entry.remuxPossible,
      status,
      progress: emptyProgress(),
      command: '',
      log: '',
      error,
      createdAt: entry.createdAt,
      startedAt: null,
      finishedAt: entry.finishedAt
    })
  }

  emitNow()
  return jobs.size
}

/** Suspend one running encoder without releasing its queue slot. */
export function pauseJob(id: string): void {
  const job = jobs.get(id)
  if (!job || job.status !== 'running') return
  const runtime = runtimes.get(id)
  const child = runtime?.child
  if (!runtime || !child || runtime.canceled) return
  try {
    child.kill('SIGSTOP')
  } catch {
    return
  }
  runtime.paused = true
  job.status = 'paused'
  syncPowerBlocker()
  emitNow()
}

/** Continue an encoder that was paused with pauseJob. */
export function resumeJob(id: string): void {
  const job = jobs.get(id)
  if (!job || job.status !== 'paused') return
  const runtime = runtimes.get(id)
  const child = runtime?.child
  if (!runtime || !child || runtime.canceled) return
  try {
    child.kill('SIGCONT')
  } catch {
    return
  }
  runtime.paused = false
  job.status = 'running'
  syncPowerBlocker()
  emitNow()
}

export function cancelJob(id: string): void {
  const job = jobs.get(id)
  if (!job) return
  if (job.status === 'queued') {
    job.status = 'canceled'
    job.finishedAt = Date.now()
    syncPowerBlocker()
    emitNow()
    return
  }
  const runtime = runtimes.get(id)
  if (!runtime) return
  runtime.canceled = true
  const child = runtime.child
  if (child) {
    if (runtime.paused) {
      try {
        child.kill('SIGCONT')
      } catch {
        // The process may already have exited.
      }
    }
    child.kill('SIGTERM')
    // `child.killed` only reports that a signal was sent, not that the process died,
    // so the escalation must be unconditional (ESRCH is caught when it is already gone).
    setTimeout(() => {
      try {
        child.kill('SIGKILL')
      } catch {
        // Already exited.
      }
    }, 4000)
  }
}

export function cancelAll(): void {
  for (const job of listJobs()) {
    if (job.status === 'queued' || job.status === 'running' || job.status === 'paused') {
      cancelJob(job.id)
    }
  }
  started = false
  syncPowerBlocker()
  emitNow()
}

export function retryJob(id: string): void {
  const job = jobs.get(id)
  if (!job || job.status === 'running' || job.status === 'paused') return
  job.status = 'queued'
  job.progress = emptyProgress()
  job.error = null
  job.log = ''
  job.command = ''
  job.startedAt = null
  job.finishedAt = null
  emitNow()
  void pump()
}

export function removeJob(id: string): void {
  const job = jobs.get(id)
  if (!job) return
  if (job.status === 'running' || job.status === 'paused') cancelJob(id)
  jobs.delete(id)
  emitNow()
}

export function clearFinished(): void {
  for (const job of listJobs()) {
    if (job.status === 'done' || job.status === 'failed' || job.status === 'canceled') {
      jobs.delete(job.id)
    }
  }
  if (jobs.size === 0) clearQueueFile()
  emitNow()
}

/** Kill every child process and clear the queue (used on app quit). */
export function shutdownJobs(): void {
  shuttingDown = true
  batchStartedAt = null
  if (powerBlockerId !== null) {
    powerSaveBlocker.stop(powerBlockerId)
    powerBlockerId = null
  }
  if (persistTimer) {
    clearTimeout(persistTimer)
    persistTimer = null
  }
  // Any job still running is about to be killed by us: record it as interrupted so the
  // next start does not present it as unfinished work that is still going.
  for (const [id, job] of jobs) {
    if (job.status === 'running' || job.status === 'paused') {
      job.status = 'failed'
      job.error = 'interrupted'
    }
    cancelJob(id)
  }
  saveQueue(listJobs())
  jobs.clear()
  runtimes.clear()
  activePids.clear()
  rememberRunningPids()
}

/** Forget the stored queue (used when the user clears the list). */
export function forgetStoredQueue(): void {
  clearQueueFile()
}
