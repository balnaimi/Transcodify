import { createReadStream, existsSync, statSync } from 'fs'
import { Readable } from 'stream'
import { protocol } from 'electron'
import { listJobs } from '../ffmpeg/jobs'
import { MEDIA_SCHEME, decodeMediaUrl, mimeFor, parseRange } from './format'

// A single, tightly scoped custom protocol streams local media to the renderer.
// Only paths that belong to a known job (or a generated preview clip) are served,
// so the renderer can never read arbitrary files through it.

const extraAllowed = new Set<string>()

/** Must be called before app.whenReady(). */
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MEDIA_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true
      }
    }
  ])
}

/** Allow a generated file (preview clip) to be streamed. */
export function allowMediaPath(filePath: string): void {
  extraAllowed.add(filePath)
}

function isAllowed(filePath: string): boolean {
  if (extraAllowed.has(filePath)) return true
  return listJobs().some((job) => job.inputPath === filePath || job.outputPath === filePath)
}

function streamOf(filePath: string, range?: { start: number; end: number }): ReadableStream {
  const stream = range
    ? createReadStream(filePath, { start: range.start, end: range.end })
    : createReadStream(filePath)
  return Readable.toWeb(stream) as unknown as ReadableStream
}

/** Must be called after app.whenReady(). */
export function initMediaProtocol(): void {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    const filePath = decodeMediaUrl(request.url)
    if (!filePath || !isAllowed(filePath) || !existsSync(filePath)) {
      return new Response(null, { status: 404 })
    }

    let size: number
    try {
      size = statSync(filePath).size
    } catch {
      return new Response(null, { status: 404 })
    }

    const mime = mimeFor(filePath)
    const range = parseRange(request.headers.get('range'), size)

    try {
      if (range) {
        return new Response(streamOf(filePath, range), {
          status: 206,
          headers: {
            'Content-Type': mime,
            'Content-Length': String(range.end - range.start + 1),
            'Content-Range': `bytes ${range.start}-${range.end}/${size}`,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-store'
          }
        })
      }
      return new Response(streamOf(filePath), {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Content-Length': String(size),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store'
        }
      })
    } catch {
      return new Response(null, { status: 500 })
    }
  })
}
