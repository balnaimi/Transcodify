import { createHash } from 'crypto'
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'fs'
import path from 'path'
import type { UpdateDownloadResult, UpdateProgress } from '../shared/types'

// Download a release asset next to the running app and verify it against the published
// sha256 before telling the user it is ready. Pure helpers are exported for tests.

let controller: AbortController | null = null

/** Name the asset keeps locally, derived from its URL. */
export function fileNameFromUrl(url: string): string {
  const clean = url.split('?')[0]
  return decodeURIComponent(clean.split('/').filter(Boolean).pop() ?? 'Transcodify.AppImage')
}

/** First hash of a `sha256sum` file: "<hash>  <name>". */
export function parseChecksum(text: string): string | null {
  const match = /^\s*([a-f0-9]{64})\b/im.exec(text)
  return match ? match[1].toLowerCase() : null
}

export function sha256OfFile(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

export function isDownloadRunning(): boolean {
  return controller !== null
}

export function cancelDownload(): void {
  controller?.abort()
  controller = null
}

/**
 * Stream `url` into `directory`, then compare it with the checksum published next to
 * the asset. Returns the local path; the file is removed when the check fails.
 */
export async function downloadAsset(
  url: string,
  directory: string,
  onProgress: (progress: UpdateProgress) => void,
  checksumUrl?: string
): Promise<UpdateDownloadResult> {
  const fileName = fileNameFromUrl(url)
  const target = path.join(directory, fileName)
  const partial = `${target}.part`
  const result: UpdateDownloadResult = {
    path: target,
    fileName,
    sizeBytes: 0,
    verified: false,
    error: null
  }

  controller = new AbortController()
  try {
    mkdirSync(directory, { recursive: true })
    const response = await fetch(url, { signal: controller.signal, redirect: 'follow' })
    if (!response.ok || !response.body) {
      return { ...result, error: `http-${response.status}` }
    }

    const totalBytes = Number(response.headers.get('content-length') ?? 0)
    let receivedBytes = 0
    const stream = createWriteStream(partial)
    const reader = response.body.getReader()

    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value) continue
        receivedBytes += value.byteLength
        if (!stream.write(Buffer.from(value))) {
          await new Promise<void>((resolve) => stream.once('drain', () => resolve()))
        }
        onProgress({
          receivedBytes,
          totalBytes,
          percent: totalBytes > 0 ? Math.min(100, (receivedBytes / totalBytes) * 100) : 0,
          phase: 'downloading'
        })
      }
    } finally {
      await new Promise<void>((resolve) => stream.end(resolve))
    }

    if (existsSync(target)) rmSync(target, { force: true })
    renameSync(partial, target)
    result.sizeBytes = receivedBytes

    onProgress({
      receivedBytes,
      totalBytes: totalBytes || receivedBytes,
      percent: 100,
      phase: 'verifying'
    })
    const hashUrl = checksumUrl ?? `${url}.sha256`
    try {
      const checksumResponse = await fetch(hashUrl, { signal: controller.signal })
      if (checksumResponse.ok) {
        const expected = parseChecksum(await checksumResponse.text())
        result.verified = expected !== null && expected === sha256OfFile(target)
        if (!result.verified) {
          rmSync(target, { force: true })
          return { ...result, error: 'checksum-mismatch' }
        }
      }
    } catch {
      // A missing checksum file is not fatal: keep the download, unverified.
    }
    return result
  } catch (error) {
    rmSync(partial, { force: true })
    const aborted = error instanceof Error && error.name === 'AbortError'
    return { ...result, error: aborted ? 'canceled' : 'download-failed' }
  } finally {
    controller = null
  }
}
