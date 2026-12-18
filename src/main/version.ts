export interface LatestRelease {
  tag: string
  name: string
  url: string
  sourceUrl: string
}

/**
 * Compare two semantic version strings (optionally prefixed with "v").
 * Returns 1 if a > b, -1 if a < b, and 0 if equal.
 */
export function compareVersions(a: string, b: string): number {
  const na = (a || '')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0)
  const nb = (b || '')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0)
  const len = Math.max(na.length, nb.length, 3)
  for (let i = 0; i < len; i++) {
    const x = na[i] ?? 0
    const y = nb[i] ?? 0
    if (x !== y) return x > y ? 1 : -1
  }
  return 0
}

/**
 * Pick the highest non-draft, non-prerelease release from the GitHub releases
 * API. The AppImage asset is preferred over checksum and metadata attachments.
 */
export function latestReleaseInfo(releases: unknown[]): LatestRelease | null {
  const list = Array.isArray(releases) ? releases : []
  let best: LatestRelease | null = null
  let bestTag = ''

  for (const raw of list) {
    const r = raw as {
      draft?: boolean
      prerelease?: boolean
      tag_name?: string
      name?: string
      html_url?: string
      assets?: Array<{ name?: string; browser_download_url?: string }>
    }
    if (r.draft || r.prerelease) continue
    const tag = (r.tag_name || '').replace(/^v/i, '')
    if (!tag) continue

    if (!best || compareVersions(tag, bestTag) > 0) {
      bestTag = tag
      const assets = (r.assets ?? []).filter((asset) => asset.browser_download_url)
      const appImage = assets.find(
        (asset) =>
          /\.AppImage$/i.test(asset.name ?? '') ||
          /\.AppImage(?:\?|$)/i.test(asset.browser_download_url ?? '')
      )
      const fallbackAsset = assets.find(
        (asset) => !/\.(?:sha256|blockmap|json|txt|ya?ml)$/i.test(asset.name ?? '')
      )
      best = {
        tag,
        name: r.name || r.tag_name || tag,
        url: (appImage ?? fallbackAsset ?? assets[0])?.browser_download_url || r.html_url || '',
        sourceUrl: r.html_url || ''
      }
    }
  }

  return best
}
