import { app } from 'electron'
import type { UpdateDownloadResult, UpdateInfo, UpdateProgress } from '../shared/types'
import { compareVersions, latestReleaseInfo } from './version'
import { cancelDownload, downloadAsset, isDownloadRunning } from './update-download'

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

export async function checkForUpdates(): Promise<UpdateInfo> {
  const currentVersion = app.getVersion()
  const empty: UpdateInfo = {
    currentVersion,
    latestVersion: currentVersion,
    hasUpdate: false,
    name: '',
    url: '',
    sourceUrl: ''
  }

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    const res = await fetch(`${UPDATE_API}/repos/${UPDATE_REPO}/releases?per_page=30`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Transcodify/${currentVersion}`
      },
      signal: controller.signal
    })
    clearTimeout(timer)

    if (!res.ok) return empty
    const releases = (await res.json()) as unknown[]
    const latest = latestReleaseInfo(releases)
    if (!latest) return empty

    return {
      currentVersion,
      latestVersion: latest.tag,
      hasUpdate: compareVersions(latest.tag, currentVersion) > 0,
      name: latest.name,
      url: latest.url,
      sourceUrl: latest.sourceUrl
    }
  } catch {
    return empty
  }
}
