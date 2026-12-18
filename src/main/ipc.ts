import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron'
import type {
  UpdateInfo,
  AddJobsRequest,
  AppState,
  ConvertOptions,
  EngineInfo,
  InspectResult,
  JobEstimate,
  MediaSide,
  QueueSnapshot,
  Settings
} from '../shared/types'
import { findTarget, resolveTargets } from './ffmpeg/catalog'
import { getEngine, getEngineWithHardware } from './ffmpeg/engine'
import {
  addJobs,
  cancelAll,
  cancelJob,
  clearFinished,
  forgetStoredQueue,
  listJobs,
  pauseJob,
  pauseQueue,
  queueSnapshot,
  removeJob,
  restoreQueue,
  resumeJob,
  retryJob,
  setJobsListener,
  startQueue,
  updateJobOptions
} from './ffmpeg/jobs'
import { probeFile } from './ffmpeg/probe'
import { estimateOutput } from './ffmpeg/estimate'
import { createPreviewClip, describeSource, openExternally } from './media/sources'
import { measureQuality } from './media/quality'
import { loadSettings, saveSettings } from './store'
import { cancelDownload, checkForUpdates, downloadUpdate, isDownloadRunning } from './updates'

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(channel, payload)
  }
}

async function getState(): Promise<AppState> {
  const settings = await loadSettings()
  const engine = await getEngine()
  return {
    settings,
    version: app.getVersion(),
    engine,
    targets: resolveTargets(engine)
  }
}

function registerIpc(): void {
  ipcMain.handle('app:getState', () => getState())

  ipcMain.handle('settings:update', async (_e, patch: Partial<Settings>) => {
    const safe = patch && typeof patch === 'object' ? patch : {}
    await saveSettings(safe)
    return getState()
  })

  ipcMain.handle('settings:setLanguage', async (_e, language: 'ar' | 'en') => {
    await saveSettings({ language: language === 'en' ? 'en' : 'ar' })
  })

  ipcMain.handle('engine:redetect', async () => {
    const engine = await getEngineWithHardware(true)
    broadcast('engine:updated', engine)
    return engine
  })

  ipcMain.handle('engine:choose', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Choose the FFmpeg binary',
      properties: ['openFile'],
      filters: [{ name: 'Executable', extensions: ['*'] }]
    })
    if (result.canceled || result.filePaths.length === 0) return getState()
    await saveSettings({ ffmpegPath: result.filePaths[0] })
    const engine = await getEngineWithHardware(true)
    broadcast('engine:updated', engine)
    return getState()
  })

  ipcMain.handle('engine:useBundled', async () => {
    await saveSettings({ ffmpegPath: null })
    const engine = await getEngineWithHardware(true)
    broadcast('engine:updated', engine)
    return getState()
  })

  ipcMain.handle('dialog:pickFiles', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Media', extensions: MEDIA_EXTENSIONS },
        { name: 'All files', extensions: ['*'] }
      ]
    })
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle('dialog:pickDirectory', async () => {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0]
  })

  ipcMain.handle('jobs:list', (): QueueSnapshot => queueSnapshot())

  ipcMain.handle('media:source', (_e, jobId: string, side: MediaSide) =>
    describeSource(String(jobId), side === 'output' ? 'output' : 'input')
  )

  ipcMain.handle('media:clip', (_e, jobId: string, side: MediaSide, positionSec: number) =>
    createPreviewClip(
      String(jobId),
      side === 'output' ? 'output' : 'input',
      Number(positionSec) || 0
    )
  )

  ipcMain.handle('media:openExternal', (_e, jobId: string, side: MediaSide) =>
    openExternally(String(jobId), side === 'output' ? 'output' : 'input')
  )

  ipcMain.handle('media:quality', (_e, jobId: string) => measureQuality(String(jobId)))
  ipcMain.handle('jobs:estimate', async (_e, id: string): Promise<JobEstimate> => {
    const failed = (error: string): JobEstimate => ({
      sizeBytes: null,
      seconds: null,
      sampleSeconds: 0,
      error
    })
    const job = listJobs().find((item) => item.id === String(id))
    if (!job) return failed('job-not-found')
    if (job.status !== 'queued') return failed('not-queued')
    const engine = await getEngine()
    if (!engine.available) return failed('engine-missing')
    const target = findTarget(engine, job.options.targetId)
    if (!target) return failed('target-unavailable')
    return estimateOutput({
      inputPath: job.inputPath,
      media: job.media,
      target,
      options: job.options,
      engine
    })
  })

  ipcMain.handle('media:inspect', async (_e, paths: string[]): Promise<InspectResult[]> => {
    const engine = await getEngine()
    const files = Array.isArray(paths)
      ? paths.filter((value): value is string => typeof value === 'string' && value.length > 0)
      : []
    const results: InspectResult[] = []
    for (const file of files) {
      if (!engine.available) {
        results.push({ path: file, media: null, error: 'engine-missing' })
        continue
      }
      try {
        results.push({ path: file, media: await probeFile(engine.ffprobePath, file), error: null })
      } catch (err) {
        results.push({
          path: file,
          media: null,
          error: err instanceof Error ? err.message : String(err)
        })
      }
    }
    return results
  })

  ipcMain.handle('jobs:add', (_e, request: AddJobsRequest) => {
    const items = Array.isArray(request?.items)
      ? request.items.filter(
          (item) => item && typeof item.path === 'string' && item.path.length > 0
        )
      : []
    if (items.length === 0) throw new Error('no-files')
    return addJobs({ items })
  })

  ipcMain.handle('jobs:updateOptions', (_e, ids: string[], patch: Partial<ConvertOptions>) => {
    const list = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
    const safe = patch && typeof patch === 'object' ? patch : {}
    return updateJobOptions(list, safe)
  })

  ipcMain.handle('queue:start', (_e, directory?: string | null) => {
    startQueue(typeof directory === 'string' && directory.length > 0 ? directory : null)
  })

  ipcMain.handle('queue:pause', () => {
    pauseQueue()
  })

  ipcMain.handle('jobs:pause', (_e, id: string) => {
    pauseJob(String(id))
  })

  ipcMain.handle('jobs:resume', (_e, id: string) => {
    resumeJob(String(id))
  })

  ipcMain.handle('jobs:cancel', (_e, id: string) => {
    cancelJob(String(id))
  })

  ipcMain.handle('jobs:cancelAll', () => {
    cancelAll()
  })

  ipcMain.handle('jobs:retry', (_e, id: string) => {
    retryJob(String(id))
  })

  ipcMain.handle('jobs:remove', (_e, id: string) => {
    removeJob(String(id))
  })

  ipcMain.handle('jobs:clearFinished', () => {
    clearFinished()
  })

  ipcMain.handle('jobs:reveal', (_e, path: string) => {
    if (typeof path === 'string' && path.length > 0) shell.showItemInFolder(path)
  })

  ipcMain.handle('clipboard:write', (_e, text: string) => {
    if (typeof text === 'string') clipboard.writeText(text)
  })

  ipcMain.handle('updates:check', () => checkForUpdates())

  ipcMain.handle('updates:download', async (_e, info: UpdateInfo) => {
    if (isDownloadRunning())
      return { path: '', fileName: '', sizeBytes: 0, verified: false, error: 'busy' }
    return downloadUpdate(info, (progress) => broadcast('update:progress', progress))
  })

  ipcMain.handle('updates:cancelDownload', () => {
    cancelDownload()
  })

  ipcMain.handle('shell:openExternal', (_e, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//.test(url)) {
      shell.openExternal(url)
    }
  })
}

const MEDIA_EXTENSIONS = [
  'mp4',
  'mkv',
  'mov',
  'avi',
  'webm',
  'flv',
  'wmv',
  'mpg',
  'mpeg',
  'm2ts',
  'ts',
  '3gp',
  'ogv',
  'vob',
  'm4v',
  'mp3',
  'm4a',
  'aac',
  'flac',
  'wav',
  'ogg',
  'oga',
  'opus',
  'wma',
  'aiff',
  'aif',
  'ac3',
  'eac3',
  'amr',
  'ape',
  'wv',
  'mpc',
  'tta',
  'gif'
]

export function initBackend(): void {
  setJobsListener((snapshot) => broadcast('queue:update', snapshot))
  registerIpc()
  // Bring back the queue of the previous session, unless the user turned it off.
  void loadSettings().then((settings) => {
    if (!settings.restoreQueue) {
      forgetStoredQueue()
      return
    }
    const restored = restoreQueue()
    if (restored > 0) broadcast('queue:update', queueSnapshot())
  })
}

/**
 * Resolve the engine right away (cheap capability read) so the UI can render, and
 * run the hardware probes later, in the background: they spawn a dozen ffmpeg
 * processes and would otherwise slow the first paint down.
 */
export async function warmEngine(): Promise<EngineInfo> {
  const engine = await getEngine()
  broadcast('engine:updated', engine)
  scheduleHardwareDetection()
  return engine
}

let hardwareScheduled = false

export function scheduleHardwareDetection(delayMs = 4000): void {
  if (hardwareScheduled) return
  hardwareScheduled = true
  setTimeout(() => {
    void loadSettings()
      .then((settings) => {
        // An explicit "CPU only" choice needs no probing; the Settings page has a
        // re-detect button for when the user changes their mind.
        if (settings.hardware === 'cpu') return null
        return getEngineWithHardware(false)
      })
      .then((engine) => {
        if (engine) broadcast('engine:updated', engine)
      })
      .catch(() => undefined)
  }, delayMs)
}
