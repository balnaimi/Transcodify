import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'http'
import { fetchLatestUpdate } from '../src/main/update-check'

let server: Server
let baseUrl = ''
let status = 200
let releases: unknown[] = []

beforeEach(async () => {
  status = 200
  releases = []
  server = createServer((request, response) => {
    if (request.url?.startsWith('/repos/balnaimi/Transcodify/releases')) {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(releases))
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
})

describe('fetchLatestUpdate', () => {
  it('reports a newer stable release and its AppImage asset', async () => {
    releases = [
      {
        tag_name: 'v1.6.0',
        name: 'Transcodify 1.6.0',
        draft: false,
        prerelease: false,
        html_url: 'https://github.com/balnaimi/Transcodify/releases/tag/v1.6.0',
        assets: [
          {
            name: 'Transcodify-1.6.0.AppImage.sha256',
            browser_download_url: 'https://x/Transcodify-1.6.0.AppImage.sha256'
          },
          {
            name: 'Transcodify-1.6.0.AppImage',
            browser_download_url: 'https://x/Transcodify-1.6.0.AppImage'
          }
        ]
      }
    ]
    const result = await fetchLatestUpdate('1.5.0', baseUrl, 'balnaimi/Transcodify')
    expect(result).toEqual({
      currentVersion: '1.5.0',
      latestVersion: '1.6.0',
      hasUpdate: true,
      name: 'Transcodify 1.6.0',
      url: 'https://x/Transcodify-1.6.0.AppImage',
      sourceUrl: 'https://github.com/balnaimi/Transcodify/releases/tag/v1.6.0',
      error: null
    })
  })

  it('reports no update when the current version is already latest', async () => {
    releases = [
      {
        tag_name: 'v1.5.0',
        name: 'Transcodify 1.5.0',
        draft: false,
        prerelease: false,
        html_url: 'https://x/releases/1.5.0',
        assets: [
          { name: 'Transcodify-1.5.0.AppImage', browser_download_url: 'https://x/1.5.0.AppImage' }
        ]
      }
    ]
    const result = await fetchLatestUpdate('1.5.0', baseUrl, 'balnaimi/Transcodify')
    expect(result.hasUpdate).toBe(false)
    expect(result.latestVersion).toBe('1.5.0')
    expect(result.error).toBeNull()
  })

  it('reports an HTTP failure instead of pretending the app is current', async () => {
    status = 503
    const result = await fetchLatestUpdate('1.5.0', baseUrl, 'balnaimi/Transcodify')
    expect(result.hasUpdate).toBe(false)
    expect(result.error).toBe('http-503')
  })

  it('reports when the API has no stable release', async () => {
    releases = [{ tag_name: 'v9.0.0', draft: false, prerelease: true }]
    const result = await fetchLatestUpdate('1.5.0', baseUrl, 'balnaimi/Transcodify')
    expect(result.error).toBe('no-release')
  })

  it('reports a network failure', async () => {
    const failingFetch = (async () => {
      throw new Error('offline')
    }) as unknown as typeof fetch
    const result = await fetchLatestUpdate(
      '1.5.0',
      'http://127.0.0.1',
      'balnaimi/Transcodify',
      failingFetch
    )
    expect(result.error).toBe('network')
    expect(result.hasUpdate).toBe(false)
  })
})
