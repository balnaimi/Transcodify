import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'http'
import { createHash } from 'crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import {
  downloadAsset,
  fileNameFromUrl,
  parseChecksum,
  sha256OfFile
} from '../src/main/update-download'

const PAYLOAD = Buffer.from('transcodify release payload'.repeat(4096))
const DIGEST = createHash('sha256').update(PAYLOAD).digest('hex')

let dir = ''
let server: Server
let baseUrl = ''
let checksum: string | null = DIGEST
let failing = false

beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'transcodify-update-'))
  checksum = DIGEST
  failing = false
  server = createServer((request, response) => {
    if (failing) {
      response.writeHead(500)
      response.end('nope')
      return
    }
    if (request.url === '/transcodify-9.9.9.AppImage.sha256') {
      if (checksum === null) {
        response.writeHead(404)
        response.end('missing')
        return
      }
      response.writeHead(200)
      response.end(`${checksum}  transcodify-9.9.9.AppImage\n`)
      return
    }
    if (request.url === '/transcodify-9.9.9.AppImage') {
      response.writeHead(200, { 'content-length': String(PAYLOAD.length) })
      response.end(PAYLOAD)
      return
    }
    response.writeHead(404)
    response.end('not found')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  baseUrl = typeof address === 'object' && address ? `http://127.0.0.1:${address.port}` : ''
})

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  rmSync(dir, { recursive: true, force: true })
})

describe('update download helpers', () => {
  it('derives the file name from the asset url', () => {
    expect(fileNameFromUrl('https://host/debe/transcodify/releases/download/v1/x.AppImage')).toBe(
      'x.AppImage'
    )
    expect(fileNameFromUrl('https://host/x.AppImage?token=abc')).toBe('x.AppImage')
    expect(fileNameFromUrl('https://host/%D9%85%D9%84%D9%81.AppImage')).toBe(
      '\u0645\u0644\u0641.AppImage'
    )
  })

  it('reads the first hash of a sha256 file', () => {
    expect(parseChecksum(`${'a'.repeat(64)}  file.AppImage\n`)).toBe('a'.repeat(64))
    expect(parseChecksum(`  ${'B'.repeat(64)} *file\n`)).toBe('b'.repeat(64))
    expect(parseChecksum('no hash here')).toBeNull()
    expect(parseChecksum('')).toBeNull()
  })

  it('hashes a file', () => {
    const file = path.join(dir, 'payload.bin')
    writeFileSync(file, PAYLOAD)
    expect(sha256OfFile(file)).toBe(DIGEST)
  })
})

describe('downloadAsset', () => {
  it('downloads, reports progress and verifies the checksum', async () => {
    const seen: number[] = []
    const result = await downloadAsset(`${baseUrl}/transcodify-9.9.9.AppImage`, dir, (progress) => {
      seen.push(progress.percent)
    })

    expect(result.error).toBeNull()
    expect(result.verified).toBe(true)
    expect(result.sizeBytes).toBe(PAYLOAD.length)
    expect(readFileSync(result.path)).toEqual(PAYLOAD)
    expect(seen.length).toBeGreaterThan(0)
    expect(seen[seen.length - 1]).toBe(100)
    // the temporary part file must not survive
    expect(existsSync(`${result.path}.part`)).toBe(false)
  })

  it('deletes a file that does not match the published checksum', async () => {
    checksum = 'f'.repeat(64)
    const result = await downloadAsset(`${baseUrl}/transcodify-9.9.9.AppImage`, dir, () => {})

    expect(result.error).toBe('checksum-mismatch')
    expect(result.verified).toBe(false)
    expect(existsSync(result.path)).toBe(false)
  })

  it('keeps the file when no checksum is published', async () => {
    checksum = null
    const result = await downloadAsset(`${baseUrl}/transcodify-9.9.9.AppImage`, dir, () => {})

    expect(result.error).toBeNull()
    expect(result.verified).toBe(false)
    expect(existsSync(result.path)).toBe(true)
  })

  it('reports a failed request without leaving a part file', async () => {
    failing = true
    const result = await downloadAsset(`${baseUrl}/transcodify-9.9.9.AppImage`, dir, () => {})

    expect(result.error).toBe('http-500')
    expect(existsSync(result.path)).toBe(false)
    expect(existsSync(`${result.path}.part`)).toBe(false)
  })
})
