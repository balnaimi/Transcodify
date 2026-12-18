import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import type {
  AddJobsRequest,
  AddJobsResult,
  AppState,
  ConvertOptions,
  EngineInfo,
  InspectResult,
  JobEstimate,
  Language,
  MediaSide,
  MediaSourceInfo,
  PreviewClipResult,
  UpdateDownloadResult,
  UpdateProgress,
  QualityReport,
  QueueSnapshot,
  Settings,
  UpdateInfo
} from '../shared/types'

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

const api = {
  getState: (): Promise<AppState> => ipcRenderer.invoke('app:getState'),
  updateSettings: (patch: Partial<Settings>): Promise<AppState> =>
    ipcRenderer.invoke('settings:update', patch),
  setLanguage: (language: Language): Promise<void> =>
    ipcRenderer.invoke('settings:setLanguage', language),
  redetectEngine: (): Promise<EngineInfo> => ipcRenderer.invoke('engine:redetect'),
  chooseEngine: (): Promise<AppState> => ipcRenderer.invoke('engine:choose'),
  useBundledEngine: (): Promise<AppState> => ipcRenderer.invoke('engine:useBundled'),

  pickFiles: (): Promise<string[]> => ipcRenderer.invoke('dialog:pickFiles'),
  pickDirectory: (): Promise<string | null> => ipcRenderer.invoke('dialog:pickDirectory'),

  /** Probe files before queueing them, so the UI can adapt to their content. */
  inspectMedia: (paths: string[]): Promise<InspectResult[]> =>
    ipcRenderer.invoke('media:inspect', paths),

  getQueue: (): Promise<QueueSnapshot> => ipcRenderer.invoke('jobs:list'),
  estimateJob: (id: string): Promise<JobEstimate> => ipcRenderer.invoke('jobs:estimate', id),

  /** Built-in player: describe/stream one side of a job. */
  describeSource: (jobId: string, side: MediaSide): Promise<MediaSourceInfo> =>
    ipcRenderer.invoke('media:source', jobId, side),
  createPreviewClip: (
    jobId: string,
    side: MediaSide,
    positionSec: number
  ): Promise<PreviewClipResult> => ipcRenderer.invoke('media:clip', jobId, side, positionSec),
  openSourceExternally: (jobId: string, side: MediaSide): Promise<void> =>
    ipcRenderer.invoke('media:openExternal', jobId, side),
  /** Compare the converted file with its source (VMAF, then SSIM/PSNR). */
  measureQuality: (jobId: string): Promise<QualityReport> =>
    ipcRenderer.invoke('media:quality', jobId),
  addJobs: (request: AddJobsRequest): Promise<AddJobsResult> =>
    ipcRenderer.invoke('jobs:add', request),
  setJobOptions: (ids: string[], patch: Partial<ConvertOptions>): Promise<void> =>
    ipcRenderer.invoke('jobs:updateOptions', ids, patch),
  startQueue: (directory?: string | null): Promise<void> =>
    ipcRenderer.invoke('queue:start', directory ?? null),
  pauseQueue: (): Promise<void> => ipcRenderer.invoke('queue:pause'),
  pauseJob: (id: string): Promise<void> => ipcRenderer.invoke('jobs:pause', id),
  resumeJob: (id: string): Promise<void> => ipcRenderer.invoke('jobs:resume', id),
  cancelJob: (id: string): Promise<void> => ipcRenderer.invoke('jobs:cancel', id),
  cancelAll: (): Promise<void> => ipcRenderer.invoke('jobs:cancelAll'),
  retryJob: (id: string): Promise<void> => ipcRenderer.invoke('jobs:retry', id),
  removeJob: (id: string): Promise<void> => ipcRenderer.invoke('jobs:remove', id),
  clearFinished: (): Promise<void> => ipcRenderer.invoke('jobs:clearFinished'),
  revealJob: (path: string): Promise<void> => ipcRenderer.invoke('jobs:reveal', path),

  writeClipboard: (text: string): Promise<void> => ipcRenderer.invoke('clipboard:write', text),
  checkForUpdates: (): Promise<UpdateInfo> => ipcRenderer.invoke('updates:check'),
  /** Download the new release next to the user's other downloads and verify it. */
  downloadUpdate: (info: UpdateInfo): Promise<UpdateDownloadResult> =>
    ipcRenderer.invoke('updates:download', info),
  cancelUpdateDownload: (): Promise<void> => ipcRenderer.invoke('updates:cancelDownload'),
  onUpdateProgress: (callback: (progress: UpdateProgress) => void): (() => void) => {
    const handler = (_event: unknown, progress: UpdateProgress): void => callback(progress)
    ipcRenderer.on('update:progress', handler)
    return () => ipcRenderer.removeListener('update:progress', handler)
  },
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('shell:openExternal', url),

  onQueueUpdate: (callback: (snapshot: QueueSnapshot) => void): (() => void) =>
    subscribe<QueueSnapshot>('queue:update', callback),
  onEngineUpdated: (callback: (engine: EngineInfo) => void): (() => void) =>
    subscribe<EngineInfo>('engine:updated', callback),

  /** Resolve the absolute path of a dropped File (sandboxed renderer). */
  pathForFile: (file: File): string => webUtils.getPathForFile(file)
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)
