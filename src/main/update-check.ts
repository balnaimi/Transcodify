import type { UpdateInfo } from '../shared/types'
import { compareVersions, latestReleaseInfo } from './version'

const CHECK_TIMEOUT_MS = 8000

/**
 * Ask GitHub Releases for the newest stable release. This layer is free of Electron
 * imports so the release lookup and its failure modes can be exercised directly.
 */
export async function fetchLatestUpdate(
  currentVersion: string,
  apiBase: string,
  repo: string,
  fetchImpl: typeof fetch = fetch
): Promise<UpdateInfo> {
  const result: UpdateInfo = {
    currentVersion,
    latestVersion: currentVersion,
    hasUpdate: false,
    name: '',
    url: '',
    sourceUrl: '',
    error: null
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS)
  try {
    const response = await fetchImpl(`${apiBase}/repos/${repo}/releases?per_page=30`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Transcodify/${currentVersion}`
      },
      signal: controller.signal
    })
    if (!response.ok) return { ...result, error: `http-${response.status}` }

    const releases = (await response.json()) as unknown[]
    const latest = latestReleaseInfo(releases)
    if (!latest) return { ...result, error: 'no-release' }

    return {
      ...result,
      latestVersion: latest.tag,
      hasUpdate: compareVersions(latest.tag, currentVersion) > 0,
      name: latest.name,
      url: latest.url,
      sourceUrl: latest.sourceUrl
    }
  } catch {
    return { ...result, error: 'network' }
  } finally {
    clearTimeout(timer)
  }
}
