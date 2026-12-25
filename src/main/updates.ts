import { app } from 'electron'
import type { UpdateDownloadResult, UpdateInfo, UpdateProgress } from '../shared/types'
import { cancelDownload, downloadAsset, isDownloadRunning } from './update-download'
import { fetchLatestUpdate } from './update-check'

// Overridable so the update flow can be exercised against a local server.
export const UPDATE_API = process.env['TRANSCODIFY_UPDATE_API'] ?? 'https://api.github.com'
export const UPDATE_REPO = process.env['TRANSCODIFY_UPDATE_REPO'] ?? 'balnaimi/Transcodify'

/**
 * Where a downloaded release is stored: the user's Downloads folder. The override
 * exists so the flow can be exercised in tests without writing to the home directory.
 */
export function downloadDirectory(): string {
  return process.env['TRANSCODIFY_DOWNLOAD_DIR'] ?? app.getPath('downloads')
}

export function downloadUpdate(
  info: UpdateInfo,
  onProgress: (progress: UpdateProgress) => void
): Promise<UpdateDownloadResult> {
  if (!info.url) {
    return Promise.resolve({
      path: '',
      fileName: '',
      sizeBytes: 0,
      verified: false,
      error: 'no-asset'
    })
  }
  return downloadAsset(info.url, downloadDirectory(), onProgress)
}

export { cancelDownload, isDownloadRunning }

export function checkForUpdates(): Promise<UpdateInfo> {
  return fetchLatestUpdate(app.getVersion(), UPDATE_API, UPDATE_REPO)
}
